import { apiAuthAdapter } from './apiAuthAdapter.js'
import { AUTH_STATUS, AuthServiceError, getConfiguredAuthMode } from './authAdapter.js'
import { mockAuthAdapter } from './mockAuthAdapter.js'

const modeListeners = new Set()
let activeMode = getConfiguredAuthMode() === 'mock' ? 'mock' : 'api'

function setActiveMode(nextMode) {
  if (activeMode !== nextMode) {
    activeMode = nextMode
    for (const listener of modeListeners) {
      listener(activeMode)
    }
  }
}

export function subscribeAuthMode(listener) {
  modeListeners.add(listener)
  return () => modeListeners.delete(listener)
}

export function getActiveAuthMode() {
  return activeMode
}

function getCurrentAdapter() {
  if (!import.meta.env?.DEV) {
    return apiAuthAdapter
  }
  return activeMode === 'mock' ? mockAuthAdapter : apiAuthAdapter
}

function shouldFallbackToMock(error) {
  if (!import.meta.env?.DEV) {
    return false
  }
  if (getConfiguredAuthMode() !== 'auto') {
    return false
  }
  return (
    error instanceof AuthServiceError &&
    (error.status === 404 || error.status === 405 || error.status === 501)
  )
}

async function callWithAdapter(methodName, ...args) {
  const adapter = getCurrentAdapter()
  try {
    return await adapter[methodName](...args)
  } catch (error) {
    if (adapter.mode === 'api' && shouldFallbackToMock(error)) {
      setActiveMode('mock')
      return mockAuthAdapter[methodName](...args)
    }
    throw error
  }
}

export const authService = {
  register: (payload) => callWithAdapter('register', payload),
  login: (payload) => callWithAdapter('login', payload),
  googleLogin: (payload) => callWithAdapter('googleLogin', payload),
  verifyEmail: (payload) => callWithAdapter('verifyEmail', payload),
  resendVerification: (payload) => callWithAdapter('resendVerification', payload),
  forgotPassword: (payload) => callWithAdapter('forgotPassword', payload),
  resetPassword: (payload) => callWithAdapter('resetPassword', payload),
  refreshSession: () => callWithAdapter('refreshSession'),
  getCurrentUser: () => callWithAdapter('getCurrentUser'),
  logout: () => callWithAdapter('logout'),
  logoutAll: () => callWithAdapter('logoutAll'),
  getPasswordPolicy: () => callWithAdapter('getPasswordPolicy'),
  listSessions: () => callWithAdapter('listSessions'),
  revokeSession: (sessionId) => callWithAdapter('revokeSession', sessionId),
  linkGoogleAccount: (payload) => callWithAdapter('linkGoogleAccount', payload),
  updateAccountPassword: (payload) => callWithAdapter('updateAccountPassword', payload),
}
