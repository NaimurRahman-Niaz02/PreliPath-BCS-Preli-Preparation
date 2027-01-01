import { toBanglaDigits } from '../../utils/examFormat'

export default function MistakeVaultTabs({
  activeStatus = 'active',
  overview = null,
  onSelectStatus,
}) {
  const tabs = [
    {
      key: 'active',
      label: 'চলমান',
      count: overview?.active_count ?? 0,
    },
    {
      key: 'mastered',
      label: 'আয়ত্তে এসেছে',
      count: overview?.mastered_count ?? 0,
    },
    {
      key: 'archived',
      label: 'আর্কাইভ',
      count: overview?.archived_count ?? 0,
    },
  ]

  return (
    <div
      role="tablist"
      aria-label="ভুলের খাতার অবস্থা"
      className="flex flex-wrap items-center gap-2 border-b border-app-border pb-3"
    >
      {tabs.map((tab) => {
        const isSelected = activeStatus === tab.key
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onSelectStatus(tab.key)}
            className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              isSelected
                ? 'border-brand-maroon bg-brand-maroon text-white'
                : 'border-app-border bg-app-surface text-app-text hover:border-brand-sage'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                isSelected
                  ? 'bg-white/20 text-white'
                  : 'bg-app-bg text-app-muted'
              }`}
            >
              {toBanglaDigits(tab.count)}
            </span>
          </button>
        )
      })}
    </div>
  )
}
