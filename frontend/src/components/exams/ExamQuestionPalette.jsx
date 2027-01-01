import { toBanglaDigits } from '../../utils/examFormat'

export default function ExamQuestionPalette({
  palette = [],
  currentPage = 1,
  pageSize = 10,
  onSelectPosition,
}) {
  const pageStart = (currentPage - 1) * pageSize + 1
  const pageEnd = currentPage * pageSize

  return (
    <aside
      aria-label="প্রশ্ন নেভিগেশন প্যালেট"
      className="rounded-xl border border-app-border bg-app-surface p-4"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-bold text-app-text">প্রশ্ন তালিকা</h2>
        <span className="text-xs text-app-muted">
          মোট {toBanglaDigits(palette.length)}টি
        </span>
      </div>

      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10 lg:grid-cols-5">
        {palette.map((item) => {
          const isCurrentPage =
            item.position >= pageStart && item.position <= pageEnd
          const isAnswered = Boolean(item.is_answered)
          const isMarked = Boolean(item.marked_for_review)

          let styleClass =
            'border-app-border bg-app-bg text-app-text hover:border-brand-sage'
          if (isAnswered && isMarked) {
            styleClass =
              'border-brand-maroon bg-brand-forest text-white ring-1 ring-brand-maroon/50'
          } else if (isAnswered) {
            styleClass = 'border-brand-forest bg-brand-forest text-white'
          } else if (isMarked) {
            styleClass = 'border-brand-maroon/50 bg-brand-cream text-brand-maroon'
          }

          return (
            <button
              key={item.id || item.position}
              type="button"
              onClick={() => onSelectPosition(item.position)}
              aria-label={`প্রশ্ন ${item.position}`}
              className={`relative flex h-9 items-center justify-center rounded-lg border text-xs font-bold transition ${styleClass} ${
                isCurrentPage ? 'ring-2 ring-brand-sage/60 ring-offset-1' : ''
              }`}
            >
              <span>{toBanglaDigits(item.position)}</span>
              {isAnswered && isMarked ? (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-white bg-brand-maroon"
                />
              ) : null}
            </button>
          )
        })}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 border-t border-app-border/75 pt-3 text-[11px] text-app-muted">
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-app-border bg-app-bg" />
          <span>উত্তরহীন</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-brand-forest" />
          <span>উত্তরিত</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-brand-maroon/50 bg-brand-cream" />
          <span>পরে দেখব</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="relative h-3 w-3 rounded border border-brand-maroon bg-brand-forest">
            <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-brand-maroon" />
          </span>
          <span>উত্তরিত + দেখব</span>
        </div>
      </div>
    </aside>
  )
}
