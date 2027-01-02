import { Loader2 } from 'lucide-react'

export default function AdminDataTable({
  columns = [],
  rows = [],
  rowKey = 'id',
  isLoading = false,
  emptyMessage = 'কোনো তথ্য পাওয়া যায়নি।',
  renderMobileCard = null,
}) {
  if (isLoading) {
    return (
      <div className="flex min-h-[180px] items-center justify-center gap-2 rounded-2xl border border-app-border bg-app-surface p-6 text-sm text-app-muted">
        <Loader2 className="h-5 w-5 animate-spin text-brand-forest" aria-hidden="true" />
        <span>তথ্য লোড হচ্ছে...</span>
      </div>
    )
  }

  if (!rows || rows.length === 0) {
    return (
      <div className="rounded-2xl border border-app-border bg-app-surface p-8 text-center text-sm text-app-muted">
        {emptyMessage}
      </div>
    )
  }

  return (
    <div className="rounded-2xl border border-app-border bg-app-surface shadow-xs">
      {/* Desktop / Tablet horizontal-safe table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-app-border bg-app-bg/70 text-xs text-app-muted">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-3 font-semibold ${col.headerClass || ''}`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-app-border">
            {rows.map((row) => (
              <tr key={row[rowKey]} className="transition hover:bg-app-bg/45">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 align-top text-xs sm:text-sm ${col.cellClass || ''}`}
                  >
                    {col.render ? col.render(row) : row[col.key] ?? '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile card stack */}
      <div className="divide-y divide-app-border md:hidden">
        {rows.map((row) =>
          renderMobileCard ? (
            <div key={row[rowKey]} className="p-4">
              {renderMobileCard(row)}
            </div>
          ) : (
            <div key={row[rowKey]} className="space-y-2 p-4">
              {columns.map((col) => (
                <div key={col.key} className="flex items-start justify-between gap-3 text-xs">
                  <span className="shrink-0 font-semibold text-app-muted">{col.label}</span>
                  <span className="text-right text-app-text">
                    {col.render ? col.render(row) : row[col.key] ?? '—'}
                  </span>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  )
}
