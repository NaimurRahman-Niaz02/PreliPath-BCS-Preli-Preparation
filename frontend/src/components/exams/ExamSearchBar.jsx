import { Search, X } from 'lucide-react'

export default function ExamSearchBar({
  value,
  onChange,
  onSubmit,
  onClear,
  isSearching = false,
}) {
  return (
    <section aria-label="পরীক্ষা খুঁজুন" className="w-full">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (onSubmit) onSubmit(value)
        }}
        className="flex items-center gap-2"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-app-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="পরীক্ষার নাম লিখে খুঁজুন..."
            aria-label="পরীক্ষার নাম লিখে খুঁজুন"
            className="w-full rounded-xl border border-app-border bg-app-surface py-3 pr-10 pl-10 text-sm text-app-text placeholder:text-app-muted focus:border-brand-forest focus:outline-none focus:ring-2 focus:ring-brand-forest/15 sm:text-base"
          />
          {value ? (
            <button
              type="button"
              onClick={() => {
                onChange('')
                if (onClear) onClear()
              }}
              aria-label="অনুসন্ধান মুছুন"
              className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-app-muted transition-colors hover:bg-app-bg hover:text-app-text"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <button
          type="submit"
          disabled={isSearching}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-forest/90 disabled:opacity-60"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">খুঁজুন</span>
        </button>
      </form>
    </section>
  )
}
