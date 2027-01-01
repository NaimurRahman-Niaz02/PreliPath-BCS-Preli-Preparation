import { Menu } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import logo from '../../assets/prelipath-logo.png'
import ProfileMenu from './ProfileMenu'

export default function Navbar({
  onOpenDrawer,
  isDrawerOpen = false,
  isAuthenticated = false,
  user = null,
  subscriptionStatus = null,
  isLoadingSubscription = false,
}) {
  const desktopLinkClass = ({ isActive }) =>
    `inline-flex min-h-[38px] items-center rounded-lg px-3 py-1.5 text-sm font-medium transition ${
      isActive
        ? 'bg-brand-cream/70 font-semibold text-brand-forest'
        : 'text-app-text hover:bg-app-bg hover:text-brand-forest'
    }`

  return (
    <header className="sticky top-0 z-30 border-b border-app-border bg-app-surface/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <Link
          to="/"
          className="flex min-w-0 items-center gap-2.5 focus:outline-none focus:ring-2 focus:ring-brand-forest/30 rounded-lg"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-cream p-1 sm:h-10 sm:w-10">
            <img
              src={logo}
              alt="PreliPath লোগো"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <span className="block truncate text-base font-bold leading-tight text-brand-forest sm:text-lg">
              PreliPath
            </span>
            <span className="hidden truncate text-[11px] text-app-muted sm:block">
              বিসিএস প্রস্তুতির সঠিক পথ
            </span>
          </div>
        </Link>

        <nav
          aria-label="ডেস্কটপ নেভিগেশন"
          className="hidden items-center gap-1 lg:flex"
        >
          <NavLink to="/" end className={desktopLinkClass}>
            হোম
          </NavLink>
          <NavLink to="/exams" className={desktopLinkClass}>
            পরীক্ষা
          </NavLink>
          <NavLink to="/practice" className={desktopLinkClass}>
            অনুশীলন
          </NavLink>
          <a
            href="/#plans"
            className="inline-flex min-h-[38px] items-center rounded-lg px-3 py-1.5 text-sm font-medium text-app-text transition hover:bg-app-bg hover:text-brand-forest"
          >
            প্ল্যানসমূহ
          </a>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <ProfileMenu
            isAuthenticated={isAuthenticated}
            user={user}
            subscriptionStatus={subscriptionStatus}
            isLoadingSubscription={isLoadingSubscription}
          />

          <button
            type="button"
            onClick={onOpenDrawer}
            aria-label="নেভিগেশন মেনু খুলুন"
            aria-expanded={isDrawerOpen}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-app-text transition hover:bg-app-bg focus:outline-none focus:ring-2 focus:ring-brand-forest/30 md:border md:border-app-border md:bg-app-surface md:hover:border-brand-sage"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  )
}
