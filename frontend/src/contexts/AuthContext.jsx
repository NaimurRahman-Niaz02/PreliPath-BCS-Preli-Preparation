import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { configureAuthClient } from '../services/api/apiClient'
import { clearCachedMySubscription } from '../services/api/subscriptionService'
import { AUTH_STATUS, AuthServiceError } from '../services/auth/authAdapter'
import {
  authService,
  getActiveAuthMode,
  subscribeAuthMode,
} from '../services/auth/authService'

export const AUTH_STATE = {
  UNAUTHENTICATED: 'unauthenticated',
  AUTHENTICATING: 'authenticating',
  AUTHENTICATED: 'authenticated',
  VERIFICATION_PENDING: 'verification_pending',
}

export const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [authStatus, setAuthStatus] = useState(AUTH_STATE.AUTHENTICATING)
  const [isInitializing, setIsInitializing] = useState(true)
  const [user, setUser] = useState(null)
  const [pendingVerification, setPendingVerification] = useState(null)
  const [authMode, setAuthMode] = useState(() => getActiveAuthMode())
  const [passwordPolicy, setPasswordPolicy] = useState(null)

  // Keep short-lived access token strictly in React memory (never localStorage/sessionStorage).
  const accessTokenRef = useRef(null)
  const bootstrapPromiseRef = useRef(null)

  const clearSessionState = useCallback((nextStatus = AUTH_STATE.UNAUTHENTICATED) => {
    accessTokenRef.current = null
    clearCachedMySubscription()
    setUser(null)
    setAuthStatus(nextStatus)
  }, [])

  const establishSession = useCallback(async (authResult) => {
    if (!authResult?.accessToken || !authResult?.user) {
      throw new AuthServiceError(
        'অথেনটিকেশন সেশন তৈরি করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
        { code: AUTH_STATUS.INTEGRATION_ERROR }
      )
    }

    accessTokenRef.current = authResult.accessToken
    if (authResult.passwordPolicy) {
      setPasswordPolicy(authResult.passwordPolicy)
    }

    let resolvedUser = authResult.user
    try {
      const meUser = await authService.getCurrentUser()
      if (meUser && typeof meUser === 'object' && meUser.id) {
        resolvedUser = meUser
      }
    } catch {
      // Keep the user object returned by the auth endpoint if /auth/me is unavailable during setup.
    }

    setPendingVerification(null)
    clearCachedMySubscription()
    setUser(resolvedUser)
    setAuthStatus(AUTH_STATE.AUTHENTICATED)
    return resolvedUser
  }, [])

  const enterPendingVerification = useCallback((verificationResult) => {
    accessTokenRef.current = null
    setUser(null)
    const retrySeconds =
      typeof verificationResult?.retryAfterSeconds === 'number'
        ? verificationResult.retryAfterSeconds
        : 60

    const pendingInfo = {
      email: verificationResult.email,
      retryAfterSeconds: retrySeconds,
      availableAt: Date.now() + retrySeconds * 1000,
      emailDeliveryStatus: verificationResult.emailDeliveryStatus || null,
      devPreviewPath: verificationResult.devPreviewPath || null,
    }
    setPendingVerification(pendingInfo)
    setAuthStatus(AUTH_STATE.VERIFICATION_PENDING)
    return pendingInfo
  }, [])

  const refreshSessionToken = useCallback(async () => {
    try {
      const refreshed = await authService.refreshSession()
      if (refreshed?.accessToken) {
        accessTokenRef.current = refreshed.accessToken
        if (refreshed.user) {
          setUser(refreshed.user)
          setAuthStatus(AUTH_STATE.AUTHENTICATED)
        }
        return refreshed.accessToken
      }
      clearSessionState(AUTH_STATE.UNAUTHENTICATED)
      return null
    } catch {
      clearSessionState(AUTH_STATE.UNAUTHENTICATED)
      return null
    }
  }, [clearSessionState])

  useEffect(() => {
    configureAuthClient({
      getAccessToken: () => accessTokenRef.current,
      onUnauthorized: refreshSessionToken,
    })
  }, [refreshSessionToken])

  useEffect(() => {
    return subscribeAuthMode((nextMode) => {
      setAuthMode(nextMode)
    })
  }, [])

  useEffect(() => {
    let cancelled = false

    async function bootstrapSession() {
      if (!bootstrapPromiseRef.current) {
        bootstrapPromiseRef.current = authService.refreshSession().catch(() => null)
      }

      try {
        const refreshed = await bootstrapPromiseRef.current
        if (!cancelled && refreshed?.accessToken) {
          await establishSession(refreshed)
        } else if (!cancelled) {
          clearSessionState(AUTH_STATE.UNAUTHENTICATED)
        }
      } catch {
        if (!cancelled) {
          clearSessionState(AUTH_STATE.UNAUTHENTICATED)
        }
      } finally {
        if (!cancelled) {
          setIsInitializing(false)
        }
      }
    }

    bootstrapSession()
    return () => {
      cancelled = true
    }
  }, [clearSessionState, establishSession])

  const register = useCallback(
    async (payload) => {
      setAuthStatus(AUTH_STATE.AUTHENTICATING)
      try {
        const result = await authService.register(payload)
        if (result.passwordPolicy) {
          setPasswordPolicy(result.passwordPolicy)
        }

        if (result.status === AUTH_STATUS.VERIFICATION_REQUIRED) {
          const pending = enterPendingVerification(result)
          return { status: AUTH_STATUS.VERIFICATION_REQUIRED, pending }
        }

        // Strict safeguard: registration should require verification unless backend explicitly authenticates.
        const authenticatedUser = await establishSession(result)
        return { status: AUTH_STATUS.AUTHENTICATED, user: authenticatedUser }
      } catch (error) {
        setAuthStatus(AUTH_STATE.UNAUTHENTICATED)
        throw error
      }
    },
    [enterPendingVerification, establishSession]
  )

  const login = useCallback(
    async (payload) => {
      setAuthStatus(AUTH_STATE.AUTHENTICATING)
      try {
        const result = await authService.login(payload)
        if (result.status === AUTH_STATUS.VERIFICATION_REQUIRED) {
          const pending = enterPendingVerification(result)
          return { status: AUTH_STATUS.VERIFICATION_REQUIRED, pending }
        }

        const authenticatedUser = await establishSession(result)
        return { status: AUTH_STATUS.AUTHENTICATED, user: authenticatedUser }
      } catch (error) {
        setAuthStatus(AUTH_STATE.UNAUTHENTICATED)
        throw error
      }
    },
    [enterPendingVerification, establishSession]
  )

  const googleLogin = useCallback(
    async (idToken) => {
      setAuthStatus(AUTH_STATE.AUTHENTICATING)
      try {
        const result = await authService.googleLogin({ idToken })
        if (result.status === AUTH_STATUS.VERIFICATION_REQUIRED) {
          const pending = enterPendingVerification(result)
          return { status: AUTH_STATUS.VERIFICATION_REQUIRED, pending }
        }
        const authenticatedUser = await establishSession(result)
        return { status: AUTH_STATUS.AUTHENTICATED, user: authenticatedUser }
      } catch (error) {
        setAuthStatus(AUTH_STATE.UNAUTHENTICATED)
        throw error
      }
    },
    [enterPendingVerification, establishSession]
  )

  const verifyEmail = useCallback(
    async (token) => {
      setAuthStatus(AUTH_STATE.AUTHENTICATING)
      try {
        const result = await authService.verifyEmail({ token })
        const authenticatedUser = await establishSession(result)
        return { status: AUTH_STATUS.AUTHENTICATED, user: authenticatedUser }
      } catch (error) {
        setAuthStatus(
          pendingVerification
            ? AUTH_STATE.VERIFICATION_PENDING
            : AUTH_STATE.UNAUTHENTICATED
        )
        throw error
      }
    },
    [establishSession, pendingVerification]
  )

  const resendVerification = useCallback(
    async (email) => {
      const result = await authService.resendVerification({ email })
      const pending = enterPendingVerification(result)
      return pending
    },
    [enterPendingVerification]
  )

  const forgotPassword = useCallback(async (email) => {
    return authService.forgotPassword({ email })
  }, [])

  const resetPassword = useCallback(
    async ({ token, newPassword }) => {
      setAuthStatus(AUTH_STATE.AUTHENTICATING)
      try {
        const result = await authService.resetPassword({ token, newPassword })
        if (!result?.accessToken || !result?.user) {
          throw new AuthServiceError(
            'পাসওয়ার্ড পরিবর্তনের পর স্বয়ংক্রিয় লগইন সেশন তৈরি করা যায়নি। অনুগ্রহ করে ব্যাকএন্ড ইন্টিগ্রেশন পরীক্ষা করুন।',
            { code: AUTH_STATUS.INTEGRATION_ERROR }
          )
        }
        const authenticatedUser = await establishSession(result)
        return { status: AUTH_STATUS.AUTHENTICATED, user: authenticatedUser }
      } catch (error) {
        clearSessionState(AUTH_STATE.UNAUTHENTICATED)
        throw error
      }
    },
    [clearSessionState, establishSession]
  )

  const refreshCurrentUser = useCallback(async () => {
    const freshUser = await authService.getCurrentUser()
    setUser(freshUser)
    setAuthStatus(AUTH_STATE.AUTHENTICATED)
    return freshUser
  }, [])

  const updateAccountPassword = useCallback(
    async ({ currentPassword = null, newPassword }) => {
      const updatedUser = await authService.updateAccountPassword({
        currentPassword,
        newPassword,
      })
      setUser(updatedUser)
      return updatedUser
    },
    []
  )

  const linkGoogleAccount = useCallback(
    async (idToken) => {
      const result = await authService.linkGoogleAccount({ idToken })
      await refreshCurrentUser()
      return result
    },
    [refreshCurrentUser]
  )

  const logout = useCallback(async () => {
    try {
      await authService.logout()
    } catch {
      // Clear local memory session regardless of network errors during logout.
    } finally {
      setPendingVerification(null)
      clearSessionState(AUTH_STATE.UNAUTHENTICATED)
    }
  }, [clearSessionState])

  const logoutAll = useCallback(async () => {
    try {
      await authService.logoutAll()
    } catch {
      // Clear local memory session regardless of network errors during logout-all.
    } finally {
      setPendingVerification(null)
      clearSessionState(AUTH_STATE.UNAUTHENTICATED)
    }
  }, [clearSessionState])

  const clearPendingVerification = useCallback(() => {
    setPendingVerification(null)
    if (authStatus === AUTH_STATE.VERIFICATION_PENDING) {
      setAuthStatus(AUTH_STATE.UNAUTHENTICATED)
    }
  }, [authStatus])

  const isAuthenticated =
    authStatus === AUTH_STATE.AUTHENTICATED && Boolean(user)

  const role = isAuthenticated ? user?.role || null : null
  const isAdmin = isAuthenticated && role === 'admin'
  const isStudent = isAuthenticated && role === 'student'

  const authProviders = useMemo(() => {
    if (!user) {
      return []
    }
    if (Array.isArray(user.auth_providers) && user.auth_providers.length > 0) {
      return user.auth_providers
    }
    return user.has_password ? ['email'] : []
  }, [user])

  const hasRole = useCallback(
    (allowedRoles) => {
      if (!isAuthenticated || !role) {
        return false
      }
      if (!allowedRoles || (Array.isArray(allowedRoles) && allowedRoles.length === 0)) {
        return true
      }
      const list = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles]
      return list.includes(role)
    },
    [isAuthenticated, role]
  )

  const canAccess = useCallback(
    ({ requiresAuth = true, allowedRoles = null } = {}) => {
      if (!requiresAuth) {
        return true
      }
      if (!isAuthenticated) {
        return false
      }
      return hasRole(allowedRoles)
    },
    [hasRole, isAuthenticated]
  )

  const value = useMemo(
    () => ({
      authStatus,
      isAuthenticated,
      isInitializing,
      user,
      role,
      isAdmin,
      isStudent,
      authProviders,
      pendingVerification,
      authMode,
      passwordPolicy,
      hasRole,
      canAccess,
      register,
      login,
      googleLogin,
      linkGoogleAccount,
      verifyEmail,
      resendVerification,
      forgotPassword,
      resetPassword,
      refreshSession: refreshSessionToken,
      refreshCurrentUser,
      updateAccountPassword,
      logout,
      logoutAll,
      clearPendingVerification,
    }),
    [
      authStatus,
      isAuthenticated,
      isInitializing,
      user,
      role,
      isAdmin,
      isStudent,
      authProviders,
      pendingVerification,
      authMode,
      passwordPolicy,
      hasRole,
      canAccess,
      register,
      login,
      googleLogin,
      linkGoogleAccount,
      verifyEmail,
      resendVerification,
      forgotPassword,
      resetPassword,
      refreshSessionToken,
      refreshCurrentUser,
      updateAccountPassword,
      logout,
      logoutAll,
      clearPendingVerification,
    ]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
