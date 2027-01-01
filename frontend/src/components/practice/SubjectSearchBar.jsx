import { Search, X } from 'lucide-react'

export default function SubjectSearchBar({ value, onChange }) {
  return (
    <section aria-label="বিষয় খুঁজুন" className="w-full">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-app-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="বিষয় খুঁজুন..."
          aria-label="বিষয় খুঁজুন"
          className="w-full rounded-xl border border-app-border bg-app-surface py-3 pr-10 pl-10 text-sm text-app-text placeholder:text-app-muted focus:border-brand-forest focus:outline-none focus:ring-2 focus:ring-brand-forest/15 sm:text-base"
        />
        {value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="অনুসন্ধান মুছুন"
            className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-app-muted transition-colors hover:bg-app-bg hover:text-app-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </section>
  )
}
