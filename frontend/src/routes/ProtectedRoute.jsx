import { Loader2, ShieldAlert } from 'lucide-react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export default function ProtectedRoute({ children, allowedRoles = null }) {
  const { isAuthenticated, isInitializing, user } = useAuth()
  const location = useLocation()

  if (isInitializing) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-app-bg px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2
            className="h-8 w-8 animate-spin text-brand-forest"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-app-muted">
            আপনার সেশন যাচাই করা হচ্ছে...
          </p>
        </div>
      </main>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(user?.role)
  ) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-app-bg px-4 py-8">
        <div className="w-full max-w-md rounded-2xl border border-app-border bg-app-surface p-6 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-brand-maroon/10 text-brand-maroon">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-app-text">
            প্রবেশাধিকার অনুমোদিত নয়
          </h1>
          <p className="mt-2 text-sm text-app-muted">
            এই পৃষ্ঠাটি দেখার জন্য আপনার অ্যাকাউন্টের প্রয়োজনীয় অনুমতি নেই।
          </p>
          <Link
            to="/dashboard"
            className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/90"
          >
            ড্যাশবোর্ডে ফিরে যান
          </Link>
        </div>
      </main>
    )
  }

  return children
}
