import { Search, X } from 'lucide-react'

export default function AdminFilters({
  searchValue = '',
  onSearchChange = null,
  searchPlaceholder = 'খুঁজুন...',
  children = null,
  onReset = null,
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-app-border bg-app-surface p-4 shadow-xs lg:flex-row lg:flex-wrap lg:items-center">
      {onSearchChange ? (
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-app-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full rounded-xl border border-app-border bg-app-bg py-2 pr-9 pl-9 text-xs font-medium text-app-text focus:border-brand-forest focus:bg-white focus:outline-none sm:text-sm"
          />
          {searchValue ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="অনুসন্ধান মুছুন"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-0.5 text-app-muted hover:text-app-text"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">{children}</div>

      {onReset ? (
        <button
          type="button"
          onClick={onReset}
          className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-app-border bg-app-bg px-3 py-1.5 text-xs font-semibold text-app-text-secondary hover:bg-app-border/40"
        >
          ফিল্টার রিসেট
        </button>
      ) : null}
    </div>
  )
}
