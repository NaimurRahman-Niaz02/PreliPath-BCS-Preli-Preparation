import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { getMySubscription } from '../../services/api/subscriptionService'
import Footer from './Footer'
import Navbar from './Navbar'
import SidebarDrawer from './SidebarDrawer'

export default function PublicLayout({
  children,
  manageSubscriptionFetch = true,
  externalSubscriptionStatus = null,
  externalLoadingSubscription = false,
}) {
  const navigate = useNavigate()
  const { isAuthenticated, isAdmin, user, logout } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [internalSubscriptionStatus, setInternalSubscriptionStatus] = useState(null)
  const [isLoadingInternal, setIsLoadingInternal] = useState(false)

  useEffect(() => {
    if (!manageSubscriptionFetch) {
      return undefined
    }
    if (!isAuthenticated) {
      setInternalSubscriptionStatus(null)
      setIsLoadingInternal(false)
      return undefined
    }
    let active = true
    setIsLoadingInternal(true)
    getMySubscription()
      .then((res) => {
        if (active) {
          setInternalSubscriptionStatus(res)
        }
      })
      .catch(() => {
        if (active) {
          setInternalSubscriptionStatus(null)
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingInternal(false)
        }
      })
    return () => {
      active = false
    }
  }, [isAuthenticated, manageSubscriptionFetch])

  const activeSubscriptionStatus = manageSubscriptionFetch
    ? internalSubscriptionStatus
    : externalSubscriptionStatus
  const activeLoadingSubscription = manageSubscriptionFetch
    ? isLoadingInternal
    : externalLoadingSubscription

  const handleLogout = useCallback(async () => {
    setIsLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } finally {
      setIsLoggingOut(false)
    }
  }, [logout, navigate])

  return (
    <div className="flex min-h-dvh flex-col bg-app-bg text-app-text">
      <Navbar
        onOpenDrawer={() => setDrawerOpen(true)}
        isDrawerOpen={drawerOpen}
        isAuthenticated={isAuthenticated}
        user={user}
        subscriptionStatus={activeSubscriptionStatus}
        isLoadingSubscription={activeLoadingSubscription}
      />

      <SidebarDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        isAuthenticated={isAuthenticated}
        isAdmin={isAdmin}
        user={user}
        subscriptionStatus={activeSubscriptionStatus}
        onLogout={handleLogout}
        isLoggingOut={isLoggingOut}
      />

      <div className="flex-1">{children}</div>

      <Footer isAuthenticated={isAuthenticated} />
    </div>
  )
}
