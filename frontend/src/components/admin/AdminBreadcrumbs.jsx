import { ChevronRight } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { buildAdminBreadcrumbs } from '../../utils/adminFormat'

export default function AdminBreadcrumbs() {
  const { pathname } = useLocation()
  const crumbs = buildAdminBreadcrumbs(pathname)

  return (
    <nav aria-label="ব্রেডক্রাম্ব নেভিগেশন" className="mb-4">
      <ol className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-app-muted">
        {crumbs.map((crumb, idx) => (
          <li key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
            {idx > 0 ? <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /> : null}
            {crumb.to ? (
              <Link to={crumb.to} className="hover:text-brand-forest hover:underline">
                {crumb.label}
              </Link>
            ) : (
              <span className="font-bold text-app-text">{crumb.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
