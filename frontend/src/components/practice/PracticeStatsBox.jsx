import { BookOpen, HelpCircle, Layers, ListOrdered } from 'lucide-react'
import { toBanglaDigits } from '../../utils/practiceFormat'

export default function PracticeStatsBox({ overview, isLoading = false }) {
  const stats = [
    {
      key: 'total_questions',
      label: 'মোট প্রশ্ন',
      value: overview ? `${toBanglaDigits(overview.total_questions)}টি` : '—',
      icon: HelpCircle,
      accentClass: 'bg-brand-maroon/10 text-brand-maroon',
    },
    {
      key: 'total_subjects',
      label: 'মোট বিষয়',
      value: overview ? `${toBanglaDigits(overview.total_subjects)}টি` : '—',
      icon: BookOpen,
      accentClass: 'bg-brand-forest/10 text-brand-forest',
    },
    {
      key: 'total_topics',
      label: 'মোট টপিক',
      value: overview ? `${toBanglaDigits(overview.total_topics)}টি` : '—',
      icon: Layers,
      accentClass: 'bg-brand-sage/15 text-brand-forest',
    },
    {
      key: 'questions_per_page',
      label: 'প্রতি পেজে প্রশ্ন',
      value: overview ? `${toBanglaDigits(overview.questions_per_page ?? 10)}টি প্রশ্ন` : '১০টি প্রশ্ন',
      icon: ListOrdered,
      accentClass: 'bg-brand-cream text-brand-maroon',
    },
  ]

  return (
    <section
      aria-label="অনুশীলন প্রশ্নব্যাংকের পরিসংখ্যান"
      className="rounded-xl border border-app-border bg-app-surface p-3.5 sm:p-4"
    >
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {stats.map((item) => {
          const Icon = item.icon
          return (
            <div
              key={item.key}
              className="flex items-center gap-3 rounded-lg border border-app-border/75 bg-app-bg/60 px-3 py-2.5"
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${item.accentClass}`}
              >
                <Icon className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-app-muted">{item.label}</p>
                {isLoading ? (
                  <div className="mt-1 h-5 w-14 animate-pulse rounded bg-app-border/80" />
                ) : (
                  <p className="truncate text-base font-bold text-app-text sm:text-lg">
                    {item.value}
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
