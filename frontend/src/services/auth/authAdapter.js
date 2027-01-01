export const AUTH_STATUS = {
  AUTHENTICATED: 'authenticated',
  VERIFICATION_REQUIRED: 'verification_required',
  PASSWORD_RESET_EMAIL_SENT: 'password_reset_email_sent',
  INVALID_CREDENTIALS: 'invalid_credentials',
  ACCOUNT_INACTIVE: 'account_inactive',
  ALREADY_VERIFIED: 'already_verified',
  ACCOUNT_LINKING_REQUIRED: 'account_linking_required',
  EMAIL_DELIVERY_FAILED: 'email_delivery_failed',
  TOKEN_EXPIRED: 'token_expired',
  TOKEN_INVALID: 'token_invalid',
  TOKEN_USED: 'token_used',
  RATE_LIMITED: 'rate_limited',
  VALIDATION_ERROR: 'validation_error',
  GOOGLE_NOT_CONFIGURED: 'google_not_configured',
  INTEGRATION_ERROR: 'integration_error',
  NETWORK_ERROR: 'network_error',
}

export class AuthServiceError extends Error {
  constructor(
    message,
    {
      code = AUTH_STATUS.INTEGRATION_ERROR,
      status = null,
      fieldErrors = {},
      retryAfterSeconds = null,
      email = null,
      details = null,
    } = {}
  ) {
    super(message)
    this.name = 'AuthServiceError'
    this.code = code
    this.status = status
    this.fieldErrors = fieldErrors
    this.retryAfterSeconds = retryAfterSeconds
    this.email = email
    this.details = details
  }
}

export function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : ''
}

export function maskEmailAddress(email) {
  const normalized = normalizeEmail(email)
  const [localPart, domain] = normalized.split('@')
  if (!localPart || !domain) {
    return normalized
  }
  if (localPart.length <= 2) {
    return `${localPart[0] || ''}***@${domain}`
  }
  return `${localPart.slice(0, 2)}${'*'.repeat(Math.min(5, localPart.length - 2))}@${domain}`
}

export function isValidEmailFormat(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email))
}

export function extractFieldErrors(details) {
  const fieldErrors = {}
  if (!details || typeof details !== 'object') {
    return fieldErrors
  }

  if (details.errors && typeof details.errors === 'object' && !Array.isArray(details.errors)) {
    for (const [key, value] of Object.entries(details.errors)) {
      if (typeof value === 'string' && value.trim()) {
        fieldErrors[key] = value
      } else if (Array.isArray(value) && typeof value[0] === 'string') {
        fieldErrors[key] = value[0]
      }
    }
  }

  if (Array.isArray(details.detail)) {
    for (const item of details.detail) {
      if (item && typeof item === 'object' && Array.isArray(item.loc)) {
        const fieldName = item.loc[item.loc.length - 1]
        if (typeof fieldName === 'string' && typeof item.msg === 'string') {
          fieldErrors[fieldName] = item.msg
        }
      }
    }
  }

  return fieldErrors
}

export function getConfiguredAuthMode() {
  if (!import.meta.env?.DEV) {
    return 'api'
  }
  const rawMode = (import.meta.env?.VITE_AUTH_MODE || 'auto').trim().toLowerCase()
  if (rawMode === 'api' || rawMode === 'mock') {
    return rawMode
  }
  return 'auto'
}
