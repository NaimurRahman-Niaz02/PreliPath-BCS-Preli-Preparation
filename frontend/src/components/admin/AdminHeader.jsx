import { useState } from 'react'
import { Bell, LogOut, Menu, ShieldCheck, User } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'

export default function AdminHeader({ onOpenDrawer }) {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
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

  return (
    <header className="sticky top-0 z-30 border-b border-app-border bg-app-surface/95 backdrop-blur-xs">
      <div className="flex h-15 items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenDrawer}
            aria-label="অ্যাডমিন মেনু খুলুন"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-app-border bg-app-bg text-app-text hover:bg-app-border/40 lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-maroon/20 bg-brand-maroon/8 px-2.5 py-1 text-xs font-bold text-brand-maroon">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>PreliPath প্রশাসন</span>
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            to="/admin/audit-logs"
            aria-label="সাম্প্রতিক অডিট কার্যক্রম"
            title="সাম্প্রতিক অডিট কার্যক্রম"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-app-border bg-app-bg text-app-text-secondary transition hover:border-brand-sage hover:text-brand-forest"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
          </Link>

          <Link
            to="/account"
            className="hidden items-center gap-2 rounded-xl border border-app-border bg-app-bg px-3 py-1.5 text-xs font-semibold text-app-text hover:border-brand-sage sm:inline-flex"
          >
            <User className="h-3.5 w-3.5 text-brand-forest" aria-hidden="true" />
            <span className="max-w-[140px] truncate">
              {user?.full_name || 'অ্যাডমিন'}
            </span>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-brand-maroon px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-maroon/90 disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isLoggingOut ? 'প্রস্থান...' : 'লগআউট'}</span>
          </button>
        </div>
      </div>
    </header>
  )
}
