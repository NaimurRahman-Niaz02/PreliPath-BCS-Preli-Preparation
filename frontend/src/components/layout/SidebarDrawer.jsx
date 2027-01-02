import { useEffect, useRef } from 'react'
import { Crown, LogIn, LogOut, User, UserPlus, X } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import {
  ACCOUNT_NAV_ITEMS,
  PRIMARY_NAV_ITEMS,
} from '../../data/landingContent'

export default function SidebarDrawer({
  isOpen = false,
  onClose,
  isAuthenticated = false,
  isAdmin = false,
  user = null,
  subscriptionStatus = null,
  onLogout,
  isLoggingOut = false,
}) {
  const closeButtonRef = useRef(null)

  useEffect(() => {
    if (!isOpen) {
      return undefined
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusTimer = setTimeout(() => {
      closeButtonRef.current?.focus()
    }, 0)

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.()
      }
    }
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      clearTimeout(focusTimer)
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  if (!isOpen) {
    return null
  }

  const isPro = Boolean(subscriptionStatus?.is_pro)
  const effectivePlan = subscriptionStatus?.effective_plan
  const visibleAccountItems = ACCOUNT_NAV_ITEMS.filter((item) => {
    if (item.requiresAdmin) {
      return isAuthenticated && isAdmin
    }
    if (item.requiresAuth) {
      return isAuthenticated
    }
    return true
  })

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="প্রধান নেভিগেশন মেনু"
    >
      <button
        type="button"
        aria-label="মেনু ওভারলে বন্ধ করুন"
        onClick={onClose}
        className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
      />

      <aside className="relative z-10 flex h-full w-76 max-w-[85vw] flex-col border-l border-app-border bg-app-surface shadow-lg">
        <div className="flex items-start gap-2.5 border-b border-app-border p-3.5">
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="মেনু বন্ধ করুন"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-app-border text-app-text transition hover:bg-app-bg focus:outline-none focus:ring-2 focus:ring-brand-forest/30"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          {isAuthenticated && user ? (
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-app-border bg-app-bg p-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-app-text">
                  {user.full_name}
                </p>
                <p className="mt-0.5 truncate text-xs text-app-muted">
                  {user.email}
                </p>
              </div>
              {effectivePlan && (
                <span
                  className={`inline-flex shrink-0 items-center gap-1 self-center rounded px-2 py-0.5 text-[11px] font-bold ${
                    isPro
                      ? 'bg-brand-maroon text-white'
                      : 'bg-brand-cream text-brand-forest'
                  }`}
                >
                  {isPro && <Crown className="h-3 w-3" aria-hidden="true" />}
                  <span>{isPro ? 'Pro' : 'Free'}</span>
                </span>
              )}
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-app-border bg-app-bg p-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-forest/10 text-brand-forest">
                <User className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-app-text">
                  স্বাগতম শিক্ষার্থী
                </p>
                <p className="truncate text-[11px] text-app-muted">
                  শুরু করতে লগইন বা নিবন্ধন করুন
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4">
          <div>
            <p className="px-2.5 text-[11px] font-bold tracking-wide text-app-muted">
              প্রধান মেনু
            </p>
            <ul className="mt-1.5 space-y-1">
              {PRIMARY_NAV_ITEMS.map(({ id, label, to, Icon, comingSoon }) => (
                <li key={id}>
                  <NavLink
                    to={to}
                    end={to === '/'}
                    onClick={onClose}
                    className={({ isActive }) =>
                      `flex min-h-[42px] items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm font-medium transition ${
                        isActive
                          ? 'bg-brand-forest text-white'
                          : 'text-app-text hover:bg-app-bg'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex items-center gap-2.5">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-brand-cream' : 'text-brand-forest'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{label}</span>
                        </span>
                        {comingSoon && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              isActive
                                ? 'bg-white/15 text-brand-cream'
                                : 'bg-brand-cream/70 text-brand-maroon'
                            }`}
                          >
                            শীঘ্রই আসছে
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-5 border-t border-app-border pt-4">
            <p className="px-2.5 text-[11px] font-bold tracking-wide text-app-muted">
              অ্যাকাউন্ট
            </p>
            <ul className="mt-1.5 space-y-1">
              {visibleAccountItems.map((item) => {
                const target =
                  !isAuthenticated && item.visitorTo ? item.visitorTo : item.to
                const IconComponent = item.Icon
                return (
                  <li key={item.id}>
                    <NavLink
                      to={target}
                      onClick={onClose}
                      className={({ isActive }) =>
                        `flex min-h-[42px] items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition ${
                          isActive
                            ? 'bg-brand-forest text-white'
                            : 'text-app-text hover:bg-app-bg'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <IconComponent
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-brand-cream' : 'text-brand-forest'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>

        <div className="border-t border-app-border p-3">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={async () => {
                await onLogout?.()
                onClose?.()
              }}
              disabled={isLoggingOut}
              className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-brand-maroon/25 bg-brand-maroon/5 px-3 py-2 text-sm font-semibold text-brand-maroon transition hover:bg-brand-maroon/10 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>লগআউট</span>
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Link
                to="/login"
                onClick={onClose}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3 py-2 text-xs font-semibold text-app-text transition hover:bg-app-bg"
              >
                <LogIn className="h-3.5 w-3.5 text-brand-forest" aria-hidden="true" />
                <span>লগইন</span>
              </Link>
              <Link
                to="/register"
                onClick={onClose}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-brand-forest px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-forest/90"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>রেজিস্ট্রেশন</span>
              </Link>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}
