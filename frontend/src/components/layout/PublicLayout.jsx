import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import {
  getCachedMySubscription,
  getMySubscription,
  subscribeMySubscriptionCache,
} from '../../services/api/subscriptionService'
import Footer from './Footer'
import Navbar from './Navbar'
import SidebarDrawer from './SidebarDrawer'

export default function PublicLayout({
  children,
  manageSubscriptionFetch = true,
  externalSubscriptionStatus = null,
  externalLoadingSubscription = false,
  showFooter = true,
}) {
  const navigate = useNavigate()
  const { isAuthenticated, isAdmin, user, logout } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const userId = user?.id ?? null
  const initialCachedSubscription = isAuthenticated
    ? getCachedMySubscription(userId)
    : null
  const [internalSubscriptionStatus, setInternalSubscriptionStatus] = useState(
    initialCachedSubscription
  )
  const [isLoadingInternal, setIsLoadingInternal] = useState(
    Boolean(isAuthenticated && !initialCachedSubscription)
  )

  useEffect(() => {
    if (!manageSubscriptionFetch) {
      return undefined
    }
    if (!isAuthenticated) {
      setInternalSubscriptionStatus(null)
      setIsLoadingInternal(false)
      return undefined
    }

    const fetchLatest = () => {
      const existingCache = getCachedMySubscription(userId)
      if (existingCache) {
        setInternalSubscriptionStatus(existingCache)
        setIsLoadingInternal(false)
        return
      }
      setIsLoadingInternal(true)
      getMySubscription({ cacheUserId: userId })
        .then((res) => {
          setInternalSubscriptionStatus(res)
        })
        .catch(() => {
          setInternalSubscriptionStatus(null)
        })
        .finally(() => {
          setIsLoadingInternal(false)
        })
    }

    fetchLatest()
    return subscribeMySubscriptionCache((entry) => {
      if (!entry) {
        fetchLatest()
      } else if (entry.userId === userId) {
        setInternalSubscriptionStatus(entry.data)
        setIsLoadingInternal(false)
      }
    })
  }, [isAuthenticated, manageSubscriptionFetch, userId])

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
        isAdmin={isAdmin}
        user={user}
        subscriptionStatus={activeSubscriptionStatus}
        isLoadingSubscription={activeLoadingSubscription}
        onLogout={handleLogout}
        isLoggingOut={isLoggingOut}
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

      {showFooter && <Footer isAuthenticated={isAuthenticated} />}
    </div>
  )
}
