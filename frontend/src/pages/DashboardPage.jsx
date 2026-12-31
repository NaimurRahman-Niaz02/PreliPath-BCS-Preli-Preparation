import { useState } from 'react'
import { LogOut, ShieldCheck, UserCheck } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import logo from '../assets/prelipath-logo.png'
import { useAuth } from '../hooks/useAuth'

export default function DashboardPage() {
  const navigate = useNavigate()
  const { user, logout, logoutAll, authMode } = useAuth()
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

  const handleLogoutAll = async () => {
    setIsLoggingOut(true)
    try {
      await logoutAll()
      navigate('/login', { replace: true })
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <main className="min-h-dvh bg-app-bg px-4 py-6 text-app-text sm:px-6 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-app-border bg-brand-forest px-5 py-4 text-white shadow-xs sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-cream p-1.5">
              <img
                src={logo}
                alt="PreliPath লোগো"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight">PreliPath</h1>
              <p className="text-xs text-brand-cream">বিসিএস প্রস্তুতির সঠিক পথ</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>লগআউট</span>
          </button>
        </header>

        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-sage/15 text-brand-forest">
                <UserCheck className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-app-muted">স্বাগতম</p>
                <h2 className="text-xl font-bold text-app-text">
                  {user?.full_name || 'PreliPath শিক্ষার্থী'}
                </h2>
                <p className="break-all text-sm text-app-muted">{user?.email}</p>
              </div>
            </div>

            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-brand-cream px-3 py-1 text-xs font-semibold text-brand-maroon">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {user?.role === 'admin' ? 'অ্যাডমিন' : 'শিক্ষার্থী'}
              </span>
            </span>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-app-border bg-app-bg p-4">
              <p className="text-xs text-app-muted">লক্ষ্য বিসিএস ব্যাচ</p>
              <p className="mt-1 text-base font-semibold text-app-text">
                {user?.target_bcs_batch || 'নির্ধারিত নয়'}
              </p>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-4">
              <p className="text-xs text-app-muted">সেশন অবস্থা</p>
              <p className="mt-1 text-base font-semibold text-brand-forest">
                যাচাইকৃত ও সক্রিয়
                {import.meta.env.DEV && authMode === 'mock'
                  ? ' (ডেভ মক)'
                  : ''}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-app-border pt-4">
            <p className="text-xs text-app-muted">
              অন্যান্য মডিউল (অনুশীলন, পরীক্ষা, মিস্টেক ভল্ট) পরবর্তী ধাপে যুক্ত হবে।
            </p>
            <button
              type="button"
              onClick={handleLogoutAll}
              disabled={isLoggingOut}
              className="min-h-[40px] cursor-pointer rounded-xl border border-brand-maroon/25 px-3.5 py-2 text-xs font-semibold text-brand-maroon transition hover:bg-brand-maroon/5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              সকল ডিভাইস থেকে লগআউট
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}
