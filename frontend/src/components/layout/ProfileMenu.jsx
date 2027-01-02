import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  CreditCard,
  Crown,
  LogIn,
  LogOut,
  Shield,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react'
import { Link } from 'react-router-dom'

export default function ProfileMenu({
  isAuthenticated = false,
  isAdmin = false,
  user = null,
  subscriptionStatus = null,
  isLoadingSubscription = false,
  onLogout = null,
  isLoggingOut = false,
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) {
      return undefined
    }
    const handleOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setMenuOpen(false)
      }
    }
    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [menuOpen])

  if (isAuthenticated) {
    const isPro = Boolean(subscriptionStatus?.is_pro)
    const hasResolvedPlan = Boolean(subscriptionStatus?.effective_plan)
    const planLabel = isPro ? 'Pro' : 'Free'

    const badgeContent = (
      <>
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand-forest/10 text-brand-forest">
          <User className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        {isLoadingSubscription && !hasResolvedPlan ? (
          <span
            aria-label="প্ল্যান লোড হচ্ছে"
            className="inline-block h-4 w-10 animate-pulse rounded bg-app-border"
          />
        ) : hasResolvedPlan ? (
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold leading-none ${
              isPro
                ? 'bg-brand-maroon text-white'
                : 'bg-brand-cream text-brand-forest'
            }`}
          >
            {isPro && <Crown className="h-3 w-3" aria-hidden="true" />}
            <span>{planLabel}</span>
          </span>
        ) : null}
      </>
    )

    return (
      <div ref={containerRef} className="relative">
        <Link
          to="/account"
          aria-label={
            hasResolvedPlan
              ? `অ্যাকাউন্ট (${user?.full_name || 'প্রোফাইল'}) — ${planLabel}`
              : 'অ্যাকাউন্ট ও প্রোফাইল'
          }
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-xs font-semibold text-app-text transition hover:border-brand-sage hover:bg-app-bg focus:outline-none focus:ring-2 focus:ring-brand-forest/30 lg:hidden"
        >
          {badgeContent}
        </Link>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={
            hasResolvedPlan
              ? `অ্যাকাউন্ট মেনু (${user?.full_name || 'প্রোফাইল'}) — ${planLabel}`
              : 'অ্যাকাউন্ট মেনু'
          }
          className="hidden min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-xs font-semibold text-app-text transition hover:border-brand-sage hover:bg-app-bg focus:outline-none focus:ring-2 focus:ring-brand-forest/30 lg:inline-flex"
        >
          {badgeContent}
          <ChevronDown
            className={`h-3.5 w-3.5 text-app-muted transition-transform ${
              menuOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {menuOpen && (
          <div
            role="menu"
            aria-label="অ্যাকাউন্ট অপশন"
            className="absolute right-0 z-50 mt-2 hidden w-56 rounded-xl border border-app-border bg-app-surface p-1.5 shadow-md lg:block"
          >
            {user ? (
              <div className="mb-1 border-b border-app-border px-3 py-2">
                <p className="truncate text-xs font-bold text-app-text">
                  {user.full_name}
                </p>
                <p className="truncate text-[11px] text-app-muted">{user.email}</p>
              </div>
            ) : null}

            <Link
              to="/account"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="flex min-h-[38px] items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-app-text transition hover:bg-app-bg"
            >
              <UserCheck className="h-4 w-4 text-brand-forest" aria-hidden="true" />
              <span>প্রোফাইল</span>
            </Link>

            <Link
              to="/plans"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="flex min-h-[38px] items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-app-text transition hover:bg-app-bg"
            >
              <CreditCard className="h-4 w-4 text-brand-forest" aria-hidden="true" />
              <span>সাবস্ক্রিপশন</span>
            </Link>

            {isAdmin ? (
              <Link
                to="/admin"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[38px] items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-app-text transition hover:bg-app-bg"
              >
                <Shield className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                <span>অ্যাডমিন</span>
              </Link>
            ) : null}

            {onLogout ? (
              <button
                type="button"
                role="menuitem"
                disabled={isLoggingOut}
                onClick={async () => {
                  setMenuOpen(false)
                  await onLogout()
                }}
                className="mt-1 flex min-h-[38px] w-full cursor-pointer items-center gap-2.5 rounded-lg border-t border-app-border px-3 py-2 text-left text-sm font-semibold text-brand-maroon transition hover:bg-brand-maroon/5 disabled:opacity-60"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>লগআউট</span>
              </button>
            ) : null}
          </div>
        )}
      </div>
    )
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label="অ্যাকাউন্ট মেনু"
        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-xs font-semibold text-app-text transition hover:border-brand-sage hover:bg-app-bg focus:outline-none focus:ring-2 focus:ring-brand-forest/30"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-app-bg text-brand-forest">
          <User className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span className="hidden sm:inline">অ্যাকাউন্ট</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-app-muted transition-transform ${
            menuOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {menuOpen && (
        <div
          role="menu"
          aria-label="লগইন ও নিবন্ধন অপশন"
          className="absolute right-0 z-50 mt-2 w-48 rounded-xl border border-app-border bg-app-surface p-1.5 shadow-md"
        >
          <Link
            to="/login"
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="flex min-h-[40px] items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-app-text transition hover:bg-app-bg"
          >
            <LogIn className="h-4 w-4 text-brand-forest" aria-hidden="true" />
            <span>লগইন করুন</span>
          </Link>
          <Link
            to="/register"
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="flex min-h-[40px] items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-brand-maroon transition hover:bg-brand-cream/40"
          >
            <UserPlus className="h-4 w-4 text-brand-maroon" aria-hidden="true" />
            <span>রেজিস্ট্রেশন করুন</span>
          </Link>
        </div>
      )}
    </div>
  )
}
