import { getBengaliOptionLabel } from '../../utils/examFormat'

export default function ExamOption({
  option,
  isSelected = false,
  disabled = false,
  onSelect,
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isSelected}
      disabled={disabled}
      onClick={() => onSelect(option.key)}
      className={`flex w-full items-start justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-brand-forest/25 disabled:cursor-not-allowed disabled:opacity-65 ${
        isSelected
          ? 'border-brand-forest bg-brand-forest/8 text-brand-forest ring-1 ring-brand-forest/30'
          : 'border-app-border bg-app-bg/45 text-app-text hover:border-brand-sage hover:bg-brand-cream/20'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <span
          className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
            isSelected
              ? 'border-brand-forest bg-brand-forest text-white'
              : 'border-app-border bg-app-surface text-app-text'
          }`}
        >
          {getBengaliOptionLabel(option.key)}
        </span>
        <span className="text-sm leading-relaxed sm:text-base">{option.text}</span>
      </div>

      {isSelected ? (
        <span className="mt-1 shrink-0 rounded-md bg-brand-forest/15 px-2 py-0.5 text-[11px] font-semibold text-brand-forest">
          নির্বাচিত
        </span>
      ) : null}
    </button>
  )
}
