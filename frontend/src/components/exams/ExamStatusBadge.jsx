export default function ExamStatusBadge({
  occurrenceStatus = null,
  statusLabel = '',
  availabilityType = 'daily_scheduled',
}) {
  if (occurrenceStatus === 'past') {
    return (
      <span className="inline-flex items-center rounded-md border border-brand-sage/40 bg-brand-sage/15 px-2.5 py-0.5 text-xs font-semibold text-brand-forest">
        {statusLabel || 'অনুশীলনযোগ্য'}
      </span>
    )
  }

  if (availabilityType === 'on_demand' && !occurrenceStatus) {
    return (
      <span className="inline-flex items-center rounded-md border border-brand-sage/40 bg-brand-sage/15 px-2.5 py-0.5 text-xs font-semibold text-brand-forest">
        যেকোনো সময়
      </span>
    )
  }

  let badgeClass = 'border-app-border bg-app-bg text-app-text'
  let label = statusLabel || 'আসন্ন'

  if (occurrenceStatus === 'started') {
    badgeClass = 'border-brand-sage/50 bg-emerald-50 text-brand-forest'
    label = statusLabel || 'শুরু হয়েছে'
  } else if (occurrenceStatus === 'today') {
    badgeClass = 'border-brand-maroon/30 bg-brand-cream text-brand-maroon'
    label = statusLabel || 'আজকের পরীক্ষা'
  }

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
    >
      {label}
    </span>
  )
}
