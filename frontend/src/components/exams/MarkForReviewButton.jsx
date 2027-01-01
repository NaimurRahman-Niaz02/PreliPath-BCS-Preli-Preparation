import { Bookmark } from 'lucide-react'

export default function MarkForReviewButton({
  marked = false,
  disabled = false,
  onToggle,
}) {
  return (
    <button
      type="button"
      aria-pressed={marked}
      disabled={disabled}
      onClick={onToggle}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
        marked
          ? 'border-brand-maroon/40 bg-brand-cream text-brand-maroon'
          : 'border-app-border bg-app-bg text-app-muted hover:border-brand-maroon/35 hover:text-brand-maroon'
      }`}
    >
      <Bookmark
        className={`h-3.5 w-3.5 ${marked ? 'fill-brand-maroon text-brand-maroon' : ''}`}
        aria-hidden="true"
      />
      <span>পরে দেখব</span>
    </button>
  )
}
