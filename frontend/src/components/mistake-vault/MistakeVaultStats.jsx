import { Archive, BookmarkX, CheckCircle2, HelpCircle, XCircle } from 'lucide-react'
import { toBanglaDigits } from '../../utils/examFormat'

export default function MistakeVaultStats({ overview, isLoading = false }) {
  const cells = [
    {
      key: 'active',
      label: 'মোট ভুলের প্রশ্ন',
      value: overview ? `${toBanglaDigits(overview.active_count)}টি` : '—',
      icon: BookmarkX,
      accentClass: 'bg-brand-maroon/10 text-brand-maroon',
    },
    {
      key: 'mastered',
      label: 'আয়ত্তে এসেছে',
      value: overview ? `${toBanglaDigits(overview.mastered_count)}টি` : '—',
      icon: CheckCircle2,
      accentClass: 'bg-brand-forest/10 text-brand-forest',
    },
    {
      key: 'archived',
      label: 'আর্কাইভ',
      value: overview ? `${toBanglaDigits(overview.archived_count)}টি` : '—',
      icon: Archive,
      accentClass: 'bg-app-bg text-app-muted',
    },
    {
      key: 'wrong',
      label: 'মোট ভুল',
      value: overview ? `${toBanglaDigits(overview.total_wrong_count)} বার` : '—',
      icon: XCircle,
      accentClass: 'bg-red-50 text-app-error',
    },
    {
      key: 'skipped',
      label: 'মোট বাদ পড়েছে',
      value: overview ? `${toBanglaDigits(overview.total_skipped_count)} বার` : '—',
      icon: HelpCircle,
      accentClass: 'bg-brand-cream text-brand-maroon',
    },
  ]

  return (
    <section
      aria-label="ভুলের খাতার পরিসংখ্যান"
      className="rounded-xl border border-app-border bg-app-surface p-3.5 sm:p-4"
    >
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {cells.map((cell, index) => {
          const Icon = cell.icon
          const spanClass = index === 4 ? 'col-span-2 sm:col-span-1' : ''
          return (
            <div
              key={cell.key}
              className={`flex items-center gap-2.5 rounded-lg border border-app-border/75 bg-app-bg/65 px-3 py-2.5 ${spanClass}`}
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${cell.accentClass}`}
              >
                <Icon className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-app-muted">{cell.label}</p>
                {isLoading ? (
                  <div className="mt-1 h-5 w-12 animate-pulse rounded bg-app-border/80" />
                ) : (
                  <p className="truncate text-sm font-bold text-app-text sm:text-base">
                    {cell.value}
                  </p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
