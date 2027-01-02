import { ADMIN_STATUS_META } from '../../utils/adminFormat'

export default function AdminStatusBadge({ status, label = null }) {
  const meta = ADMIN_STATUS_META[status] || {
    label: label || status || '—',
    badgeClass: 'border-app-border bg-app-bg text-app-text',
  }
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
    >
      {label || meta.label}
    </span>
  )
}
