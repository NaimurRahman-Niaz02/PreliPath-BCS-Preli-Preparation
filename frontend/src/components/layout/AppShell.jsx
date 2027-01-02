import { useState } from 'react'
import { BarChart3, CalendarCheck2, LayoutDashboard, LogOut, Shield, ShieldCheck, UserCog } from 'lucide-react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import logo from '../../assets/prelipath-logo.png'
import { useAuth } from '../../hooks/useAuth'

export default function AppShell({ children }) {
  const navigate = useNavigate()
  const { user, isAdmin, logout } = useAuth()
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  const handleLogout = async () => {
    setIsLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } finally {
      setIsLoggingOut(false)
    }
  }

  const navLinkClass = ({ isActive }) =>
    `inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
      isActive
        ? 'bg-brand-cream text-brand-forest'
        : 'text-white/85 hover:bg-white/10 hover:text-white'
    }`

  return (
    <div className="min-h-dvh bg-app-bg text-app-text">
      <header className="border-b border-app-border bg-brand-forest text-white shadow-xs">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-cream p-1">
              <img
                src={logo}
                alt="PreliPath লোগো"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <span className="block text-base font-bold leading-tight">
                PreliPath
              </span>
              <span className="block text-[11px] text-brand-cream">
                বিসিএস প্রস্তুতির সঠিক পথ
              </span>
            </div>
          </Link>

          <nav
            aria-label="প্রধান নেভিগেশন"
            className="flex flex-wrap items-center gap-1.5 sm:gap-2"
          >
            <NavLink to="/dashboard" end className={navLinkClass}>
              <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
              <span>ড্যাশবোর্ড</span>
            </NavLink>

            <NavLink to="/dashboard/ai-analysis" className={navLinkClass}>
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
              <span>দুর্বলতা বিশ্লেষণ</span>
            </NavLink>

            <NavLink to="/dashboard/ai-study-plan" className={navLinkClass}>
              <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
              <span>স্টাডি প্ল্যান</span>
            </NavLink>

            <NavLink to="/account" className={navLinkClass}>
              <UserCog className="h-4 w-4" aria-hidden="true" />
              <span>অ্যাকাউন্ট</span>
            </NavLink>

            {isAdmin && (
              <NavLink to="/admin" className={navLinkClass}>
                <Shield className="h-4 w-4" aria-hidden="true" />
                <span>অ্যাডমিন</span>
              </NavLink>
            )}
          </nav>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-brand-cream sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{user?.role === 'admin' ? 'অ্যাডমিন' : 'শিক্ষার্থী'}</span>
            </span>

            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>লগআউট</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  )
}
