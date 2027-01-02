import { Crown, Menu } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import logo from '../../assets/prelipath-logo.png'
import { PRIMARY_NAV_ITEMS } from '../../data/landingContent'
import ProfileMenu from './ProfileMenu'

export default function Navbar({
  onOpenDrawer,
  isDrawerOpen = false,
  isAuthenticated = false,
  isAdmin = false,
  user = null,
  subscriptionStatus = null,
  isLoadingSubscription = false,
  onLogout = null,
  isLoggingOut = false,
}) {
  const desktopLinkClass = ({ isActive }) =>
    `inline-flex min-h-[38px] items-center whitespace-nowrap rounded-lg px-2 py-1.5 text-[13px] font-medium transition xl:px-2.5 xl:text-sm ${
      isActive
        ? 'bg-brand-cream/70 font-semibold text-brand-forest'
        : 'text-app-text hover:bg-app-bg hover:text-brand-forest'
    }`

  const isPro = Boolean(subscriptionStatus?.is_pro)

  return (
    <header className="sticky top-0 z-30 border-b border-app-border bg-app-surface/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-forest/30"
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
            <span className="hidden truncate text-[11px] text-app-muted sm:block lg:hidden xl:block">
              বিসিএস প্রস্তুতির সঠিক পথ
            </span>
          </div>
        </Link>

        <nav
          aria-label="ডেস্কটপ নেভিগেশন"
          className="hidden flex-1 items-center justify-center gap-0.5 lg:flex xl:gap-1"
        >
          {PRIMARY_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.id}
              to={item.to}
              end={item.to === '/'}
              className={desktopLinkClass}
            >
              {item.navLabel || item.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/plans"
            className={`hidden min-h-[38px] min-w-[104px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition lg:inline-flex xl:text-sm ${
              isPro
                ? 'border border-brand-maroon/25 bg-brand-cream/65 text-brand-maroon hover:bg-brand-cream'
                : 'bg-brand-maroon text-white hover:bg-brand-maroon/90'
            }`}
          >
            <Crown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{isPro ? 'সাবস্ক্রিপশন' : 'আপগ্রেড'}</span>
          </Link>

          <ProfileMenu
            isAuthenticated={isAuthenticated}
            isAdmin={isAdmin}
            user={user}
            subscriptionStatus={subscriptionStatus}
            isLoadingSubscription={isLoadingSubscription}
            onLogout={onLogout}
            isLoggingOut={isLoggingOut}
          />

          <button
            type="button"
            onClick={onOpenDrawer}
            aria-label="নেভিগেশন মেনু খুলুন"
            aria-expanded={isDrawerOpen}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-app-text transition hover:bg-app-bg focus:outline-none focus:ring-2 focus:ring-brand-forest/30 lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  )
}
