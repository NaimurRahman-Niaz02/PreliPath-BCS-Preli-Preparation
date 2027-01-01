import { toBanglaDigits } from '../../utils/examFormat'

export default function MistakeVaultProgress({
  status = 'active',
  consecutiveCorrect = 0,
  masteryThreshold = 1,
}) {
  const safeThreshold = Math.max(1, Number(masteryThreshold) || 1)
  const clamped = Math.min(safeThreshold, Math.max(0, Number(consecutiveCorrect) || 0))
  const percent = Math.round((clamped / safeThreshold) * 100)

  let badgeLabel = 'চলমান'
  let badgeClass = 'border-brand-maroon/30 bg-brand-cream text-brand-maroon'
  if (status === 'mastered') {
    badgeLabel = 'আয়ত্তে এসেছে'
    badgeClass = 'border-brand-sage/45 bg-emerald-50 text-brand-forest'
  } else if (status === 'archived') {
    badgeLabel = 'আর্কাইভ'
    badgeClass = 'border-app-border bg-app-bg text-app-muted'
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span
          className={`inline-flex items-center rounded-md border px-2 py-0.5 font-semibold ${badgeClass}`}
        >
          {badgeLabel}
        </span>

        <span className="font-semibold text-app-text">
          পরপর সঠিক উত্তর: {toBanglaDigits(consecutiveCorrect)} / {toBanglaDigits(safeThreshold)}
        </span>
      </div>

      <div
        aria-hidden="true"
        className="h-1.5 w-full overflow-hidden rounded-full bg-app-bg"
      >
        <div
          className={`h-full transition-all ${
            status === 'mastered' ? 'bg-brand-forest' : 'bg-brand-maroon'
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}
