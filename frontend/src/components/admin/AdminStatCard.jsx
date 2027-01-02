export default function AdminStatCard({
  label,
  value,
  sub = null,
  icon: Icon = null,
  accent = 'forest',
}) {
  const accentClass =
    accent === 'maroon'
      ? 'bg-brand-maroon/10 text-brand-maroon'
      : accent === 'sage'
        ? 'bg-brand-sage/15 text-brand-forest'
        : 'bg-brand-forest/10 text-brand-forest'

  return (
    <article className="rounded-2xl border border-app-border bg-app-surface p-4 shadow-xs sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-app-muted">{label}</p>
        {Icon ? (
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${accentClass}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-2xl font-bold text-app-text">{value}</p>
      {sub ? <p className="mt-1 text-xs text-app-muted">{sub}</p> : null}
    </article>
  )
}
