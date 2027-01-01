import { Search, X } from 'lucide-react'

const SORT_OPTIONS = [
  { value: 'recently_attempted', label: 'সম্প্রতি অনুশীলিত' },
  { value: 'most_wrong', label: 'সবচেয়ে বেশি ভুল/বাদ' },
  { value: 'recently_added', label: 'সম্প্রতি যোগ করা' },
  { value: 'oldest_first', label: 'সবচেয়ে পুরোনো আগে' },
]

export default function MistakeVaultFilters({
  searchInput,
  onSearchInputChange,
  onSubmitSearch,
  onClearSearch,
  subjects = [],
  selectedSubjectId = '',
  selectedTopicId = '',
  selectedSort = 'recently_attempted',
  onChangeSubject,
  onChangeTopic,
  onChangeSort,
}) {
  const activeSubject = subjects.find((s) => s.id === selectedSubjectId) || null
  const availableTopics = activeSubject ? activeSubject.topics || [] : []

  return (
    <section aria-label="অনুসন্ধান ও ফিল্টার" className="space-y-3">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmitSearch()
        }}
        className="flex items-center gap-2"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-app-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(event) => onSearchInputChange(event.target.value)}
            placeholder="প্রশ্ন খুঁজুন..."
            aria-label="প্রশ্ন খুঁজুন"
            className="w-full rounded-xl border border-app-border bg-app-surface py-2.5 pr-9 pl-9 text-sm text-app-text placeholder:text-app-muted focus:border-brand-forest focus:outline-none focus:ring-2 focus:ring-brand-forest/15"
          />
          {searchInput ? (
            <button
              type="button"
              onClick={onClearSearch}
              aria-label="অনুসন্ধান মুছুন"
              className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-app-muted hover:bg-app-bg hover:text-app-text"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <button
          type="submit"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-forest/90"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">খুঁজুন</span>
        </button>
      </form>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div>
          <label htmlFor="mv-subject-filter" className="mb-1 block text-xs font-medium text-app-muted">
            বিষয়
          </label>
          <select
            id="mv-subject-filter"
            value={selectedSubjectId}
            onChange={(event) => onChangeSubject(event.target.value)}
            className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-sm text-app-text focus:border-brand-forest focus:outline-none"
          >
            <option value="">সব বিষয়</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name_bn || subject.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="mv-topic-filter" className="mb-1 block text-xs font-medium text-app-muted">
            টপিক
          </label>
          <select
            id="mv-topic-filter"
            value={selectedTopicId}
            disabled={!selectedSubjectId || availableTopics.length === 0}
            onChange={(event) => onChangeTopic(event.target.value)}
            className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-sm text-app-text focus:border-brand-forest focus:outline-none disabled:bg-app-bg disabled:text-app-muted"
          >
            <option value="">সব টপিক</option>
            {availableTopics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.name_bn || topic.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="mv-sort-filter" className="mb-1 block text-xs font-medium text-app-muted">
            সাজান
          </label>
          <select
            id="mv-sort-filter"
            value={selectedSort}
            onChange={(event) => onChangeSort(event.target.value)}
            className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-sm text-app-text focus:border-brand-forest focus:outline-none"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </section>
  )
}
