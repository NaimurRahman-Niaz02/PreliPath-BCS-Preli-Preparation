import { formatAdminNumber, formatAdminShortDateBn } from '../../../utils/adminFormat'

export function AdminTrendBarChart({
  title,
  data = [],
  barColor = '#17433F',
  emptyText = 'এই সময়সীমায় কোনো তথ্য নেই।',
}) {
  const slice = Array.isArray(data) ? data.slice(-14) : []
  const maxVal = Math.max(1, ...slice.map((d) => Number(d.count || 0)))
  const totalCount = slice.reduce((acc, item) => acc + Number(item.count || 0), 0)

  return (
    <article className="rounded-2xl border border-app-border bg-app-surface p-4 shadow-xs sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-app-text">{title}</h3>
        <span className="text-xs font-semibold text-app-muted">
          মোট: {formatAdminNumber(totalCount)}
        </span>
      </div>

      {slice.length === 0 ? (
        <p className="mt-6 text-center text-xs text-app-muted">{emptyText}</p>
      ) : (
        <div className="mt-4">
          <div className="flex h-36 items-end gap-1.5">
            {slice.map((item) => {
              const count = Number(item.count || 0)
              const heightPct = count > 0 ? Math.max(8, Math.round((count / maxVal) * 100)) : 3
              return (
                <div
                  key={item.date}
                  title={`${formatAdminShortDateBn(item.date)}: ${formatAdminNumber(count)}`}
                  className="flex flex-1 flex-col items-center justify-end gap-1"
                >
                  <div
                    className="w-full rounded-t-md transition-all"
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: count > 0 ? barColor : '#E3E8E2',
                    }}
                  />
                </div>
              )
            })}
          </div>
          <div className="mt-2 flex justify-between text-[10px] text-app-muted">
            <span>{formatAdminShortDateBn(slice[0]?.date)}</span>
            <span>{formatAdminShortDateBn(slice[slice.length - 1]?.date)}</span>
          </div>
        </div>
      )}
    </article>
  )
}

export function AdminHorizontalBreakdownChart({
  title,
  items = [],
  labelKey = 'name',
  valueKey = 'active_questions',
  barColor = '#558467',
}) {
  const maxVal = Math.max(1, ...items.map((item) => Number(item[valueKey] || 0)))

  return (
    <article className="rounded-2xl border border-app-border bg-app-surface p-4 shadow-xs sm:p-5">
      <h3 className="text-sm font-bold text-app-text">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-4 text-xs text-app-muted">কোনো তথ্য নেই।</p>
      ) : (
        <div className="mt-3 space-y-2.5">
          {items.map((item, idx) => {
            const val = Number(item[valueKey] || 0)
            const widthPct = val > 0 ? Math.max(4, Math.round((val / maxVal) * 100)) : 0
            return (
              <div key={`${item[labelKey]}-${idx}`} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-app-text">{item[labelKey]}</span>
                  <span className="shrink-0 font-bold text-app-text">
                    {formatAdminNumber(val)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-app-bg">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </article>
  )
}

export function AdminRatioCard({ title, segments = [] }) {
  const total = segments.reduce((acc, s) => acc + Number(s.count || 0), 0)
  const palette = ['#17433F', '#4B1426', '#558467', '#68756E']

  return (
    <article className="rounded-2xl border border-app-border bg-app-surface p-4 shadow-xs sm:p-5">
      <h3 className="text-sm font-bold text-app-text">{title}</h3>
      <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-app-bg">
        {total > 0
          ? segments.map((seg, idx) => {
              const pct = (Number(seg.count || 0) / total) * 100
              if (pct <= 0) return null
              return (
                <div
                  key={seg.label}
                  style={{
                    width: `${pct}%`,
                    backgroundColor: palette[idx % palette.length],
                  }}
                />
              )
            })
          : null}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        {segments.map((seg, idx) => {
          const pct = total > 0 ? Math.round((Number(seg.count || 0) / total) * 100) : 0
          return (
            <div key={seg.label} className="rounded-xl border border-app-border bg-app-bg p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-app-muted">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: palette[idx % palette.length] }}
                />
                <span>{seg.label}</span>
              </div>
              <p className="mt-1 text-base font-bold text-app-text">
                {formatAdminNumber(seg.count)}{' '}
                <span className="text-xs font-medium text-app-muted">
                  ({formatAdminNumber(pct)}%)
                </span>
              </p>
            </div>
          )
        })}
      </div>
    </article>
  )
}
