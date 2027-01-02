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

          const styleClass = isAnswered
            ? 'border-brand-forest bg-brand-forest text-white'
            : 'border-app-border bg-app-bg text-app-text hover:border-brand-sage'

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
      </div>
    </aside>
  )
}
