import { Loader2 } from 'lucide-react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export default function PublicOnlyRoute({ children }) {
  const { isAuthenticated, isInitializing } = useAuth()

  if (isInitializing) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-app-bg px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2
            className="h-8 w-8 animate-spin text-brand-forest"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-app-muted">
            লোড হচ্ছে...
          </p>
        </div>
      </main>
    )
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />
  }

  return children
}
