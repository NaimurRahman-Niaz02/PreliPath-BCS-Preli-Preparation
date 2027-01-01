import { AUTH_STATUS, AuthServiceError, normalizeEmail } from './authAdapter.js'

/**
 * Development-only in-memory mock adapter.
 * Simulates PreliPath's pending-registration-before-account-creation workflow
 * without storing tokens or credentials in browser persistent storage.
 */

const RESEND_COOLDOWN_MS = 60_000
const VERIFICATION_TTL_MS = 15 * 60_000
const RESET_TTL_MS = 15 * 60_000

const usersByEmail = new Map()
const pendingByEmail = new Map()
const verificationTokens = new Map()
const resetTokens = new Map()

let activeMockSession = null

function createRandomToken(prefix) {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2)}`
  return `${prefix}_${randomPart}`
}

function toPublicUser(record) {
  return {
    id: record.id,
    full_name: record.full_name,
    email: record.email,
    role: record.role,
    target_bcs_batch: record.target_bcs_batch,
    is_active: record.is_active,
    has_password: Boolean(record.password),
  }
}

function createSessionForUser(userRecord) {
  const accessToken = createRandomToken('mock_access')
  activeMockSession = {
    userId: userRecord.id,
    email: userRecord.email,
    accessToken,
  }
  return {
    status: AUTH_STATUS.AUTHENTICATED,
    accessToken,
    tokenType: 'bearer',
    user: toPublicUser(userRecord),
  }
}

function issueVerificationTokenForPending(pendingRecord) {
  const token = createRandomToken('mock_verify')
  pendingRecord.latestToken = token
  pendingRecord.resendAvailableAt = Date.now() + RESEND_COOLDOWN_MS
  verificationTokens.set(token, {
    email: pendingRecord.email,
    expiresAt: Date.now() + VERIFICATION_TTL_MS,
    usedAt: null,
  })
  return token
}

function getActivePending(email) {
  const pending = pendingByEmail.get(email)
  if (!pending) {
    return null
  }
  if (Date.now() > pending.expiresAt) {
    pendingByEmail.delete(email)
    return null
  }
  return pending
}

function getRemainingCooldownSeconds(resendAvailableAt) {
  const remaining = Math.ceil((resendAvailableAt - Date.now()) / 1000)
  return remaining > 0 ? remaining : 0
}

export const mockAuthAdapter = {
  mode: 'mock',

  async register({ fullName, email, targetBcsBatch, password }) {
    const normalizedEmail = normalizeEmail(email)

    const existingUser = usersByEmail.get(normalizedEmail)
    if (existingUser) {
      throw new AuthServiceError(
        'এই ইমেইল ঠিকানা দিয়ে ইতিমধ্যেই একটি যাচাইকৃত অ্যাকাউন্ট রয়েছে। অনুগ্রহ করে লগইন করুন।',
        { code: AUTH_STATUS.ALREADY_VERIFIED, status: 409, email: normalizedEmail }
      )
    }

    const existingPending = getActivePending(normalizedEmail)
    if (existingPending) {
      return {
        status: AUTH_STATUS.VERIFICATION_REQUIRED,
        email: normalizedEmail,
        retryAfterSeconds: getRemainingCooldownSeconds(existingPending.resendAvailableAt),
        devPreviewPath: `/verify-email?token=${encodeURIComponent(existingPending.latestToken)}`,
      }
    }

    const pendingRecord = {
      full_name: fullName.trim(),
      email: normalizedEmail,
      target_bcs_batch: targetBcsBatch.trim(),
      password,
      expiresAt: Date.now() + VERIFICATION_TTL_MS,
      resendAvailableAt: Date.now() + RESEND_COOLDOWN_MS,
      latestToken: null,
    }
    const token = issueVerificationTokenForPending(pendingRecord)
    pendingByEmail.set(normalizedEmail, pendingRecord)

    return {
      status: AUTH_STATUS.VERIFICATION_REQUIRED,
      email: normalizedEmail,
      retryAfterSeconds: 60,
      devPreviewPath: `/verify-email?token=${encodeURIComponent(token)}`,
    }
  },

  async login({ email, password }) {
    const normalizedEmail = normalizeEmail(email)

    const pending = getActivePending(normalizedEmail)
    if (pending) {
      return {
        status: AUTH_STATUS.VERIFICATION_REQUIRED,
        email: normalizedEmail,
        retryAfterSeconds: getRemainingCooldownSeconds(pending.resendAvailableAt),
        devPreviewPath: `/verify-email?token=${encodeURIComponent(pending.latestToken)}`,
      }
    }

    const userRecord = usersByEmail.get(normalizedEmail)
    if (!userRecord || userRecord.password !== password) {
      throw new AuthServiceError('ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।', {
        code: AUTH_STATUS.INVALID_CREDENTIALS,
        status: 401,
      })
    }

    if (!userRecord.is_active) {
      throw new AuthServiceError(
        'আপনার অ্যাকাউন্টটি নিষ্ক্রিয় রয়েছে। সহায়তার জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।',
        { code: AUTH_STATUS.ACCOUNT_INACTIVE, status: 403 }
      )
    }

    return createSessionForUser(userRecord)
  },

  async googleLogin() {
    throw new AuthServiceError(
      'Google সাইন-ইন যাচাই করতে সক্রিয় ব্যাকএন্ড API ও Google Client ID প্রয়োজন। ডেভেলপমেন্ট মক মোডে এটি অনুমোদিত নয়।',
      { code: AUTH_STATUS.GOOGLE_NOT_CONFIGURED, status: 501 }
    )
  },

  async verifyEmail({ token }) {
    const tokenRecord = verificationTokens.get(token)
    if (!tokenRecord) {
      throw new AuthServiceError('যাচাইকরণ লিংকটি সঠিক নয়।', {
        code: AUTH_STATUS.TOKEN_INVALID,
        status: 400,
      })
    }

    if (tokenRecord.usedAt) {
      throw new AuthServiceError('এই যাচাইকরণ লিংকটি ইতিমধ্যেই ব্যবহার করা হয়েছে।', {
        code: AUTH_STATUS.TOKEN_USED,
        status: 400,
        email: tokenRecord.email,
      })
    }

    if (Date.now() > tokenRecord.expiresAt) {
      throw new AuthServiceError('যাচাইকরণ লিংকের মেয়াদ শেষ হয়েছে।', {
        code: AUTH_STATUS.TOKEN_EXPIRED,
        status: 400,
        email: tokenRecord.email,
      })
    }

    const pending = getActivePending(tokenRecord.email)
    if (!pending) {
      throw new AuthServiceError(
        'অপেক্ষমাণ নিবন্ধনের মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে আবার নিবন্ধন করুন।',
        {
          code: AUTH_STATUS.TOKEN_EXPIRED,
          status: 400,
          email: tokenRecord.email,
        }
      )
    }

    tokenRecord.usedAt = Date.now()
    pendingByEmail.delete(tokenRecord.email)

    const userRecord = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `mock-user-${Date.now()}`,
      full_name: pending.full_name,
      email: pending.email,
      password: pending.password,
      role: 'student',
      target_bcs_batch: pending.target_bcs_batch,
      is_active: true,
    }
    usersByEmail.set(userRecord.email, userRecord)

    return createSessionForUser(userRecord)
  },

  async resendVerification({ email }) {
    const normalizedEmail = normalizeEmail(email)
    const existingUser = usersByEmail.get(normalizedEmail)
    if (existingUser) {
      throw new AuthServiceError(
        'এই অ্যাকাউন্টটি ইতিমধ্যেই যাচাইকৃত। অনুগ্রহ করে লগইন করুন।',
        { code: AUTH_STATUS.ALREADY_VERIFIED, status: 409, email: normalizedEmail }
      )
    }

    const pending = getActivePending(normalizedEmail)
    if (!pending) {
      throw new AuthServiceError(
        'এই ইমেইলের কোনো সক্রিয় অপেক্ষমাণ নিবন্ধন পাওয়া যায়নি। অনুগ্রহ করে আবার নিবন্ধন করুন।',
        { code: AUTH_STATUS.TOKEN_EXPIRED, status: 404, email: normalizedEmail }
      )
    }

    const remaining = getRemainingCooldownSeconds(pending.resendAvailableAt)
    if (remaining > 0) {
      throw new AuthServiceError(
        `অনুগ্রহ করে ${remaining} সেকেন্ড পর আবার যাচাইকরণ ইমেইল পাঠানোর চেষ্টা করুন।`,
        {
          code: AUTH_STATUS.RATE_LIMITED,
          status: 429,
          retryAfterSeconds: remaining,
          email: normalizedEmail,
        }
      )
    }

    const nextToken = issueVerificationTokenForPending(pending)
    return {
      status: AUTH_STATUS.VERIFICATION_REQUIRED,
      email: normalizedEmail,
      retryAfterSeconds: 60,
      devPreviewPath: `/verify-email?token=${encodeURIComponent(nextToken)}`,
    }
  },

  async forgotPassword({ email }) {
    const normalizedEmail = normalizeEmail(email)
    const existingUser = usersByEmail.get(normalizedEmail)
    let devPreviewPath = null

    if (existingUser) {
      const token = createRandomToken('mock_reset')
      resetTokens.set(token, {
        email: normalizedEmail,
        expiresAt: Date.now() + RESET_TTL_MS,
        usedAt: null,
      })
      devPreviewPath = `/reset-password?token=${encodeURIComponent(token)}`
    }

    return {
      status: AUTH_STATUS.PASSWORD_RESET_EMAIL_SENT,
      devPreviewPath,
    }
  },

  async resetPassword({ token, newPassword }) {
    const tokenRecord = resetTokens.get(token)
    if (!tokenRecord) {
      throw new AuthServiceError('পাসওয়ার্ড পরিবর্তনের লিংকটি সঠিক নয়।', {
        code: AUTH_STATUS.TOKEN_INVALID,
        status: 400,
      })
    }

    if (tokenRecord.usedAt) {
      throw new AuthServiceError('পাসওয়ার্ড পরিবর্তনের এই লিংকটি ইতিমধ্যে ব্যবহার করা হয়েছে।', {
        code: AUTH_STATUS.TOKEN_USED,
        status: 400,
      })
    }

    if (Date.now() > tokenRecord.expiresAt) {
      throw new AuthServiceError('পাসওয়ার্ড পরিবর্তনের লিংকের মেয়াদ শেষ হয়েছে।', {
        code: AUTH_STATUS.TOKEN_EXPIRED,
        status: 400,
      })
    }

    const userRecord = usersByEmail.get(tokenRecord.email)
    if (!userRecord) {
      throw new AuthServiceError('সংশ্লিষ্ট অ্যাকাউন্টটি পাওয়া যায়নি।', {
        code: AUTH_STATUS.TOKEN_INVALID,
        status: 400,
      })
    }

    userRecord.password = newPassword
    tokenRecord.usedAt = Date.now()
    activeMockSession = null

    return createSessionForUser(userRecord)
  },

  async refreshSession() {
    if (!activeMockSession) {
      throw new AuthServiceError('কোনো সক্রিয় সেশন নেই।', {
        code: AUTH_STATUS.INVALID_CREDENTIALS,
        status: 401,
      })
    }
    const userRecord = usersByEmail.get(activeMockSession.email)
    if (!userRecord) {
      activeMockSession = null
      throw new AuthServiceError('কোনো সক্রিয় সেশন নেই।', {
        code: AUTH_STATUS.INVALID_CREDENTIALS,
        status: 401,
      })
    }
    return createSessionForUser(userRecord)
  },

  async getCurrentUser() {
    if (!activeMockSession) {
      throw new AuthServiceError('লগইন করা নেই।', {
        code: AUTH_STATUS.INVALID_CREDENTIALS,
        status: 401,
      })
    }
    const userRecord = usersByEmail.get(activeMockSession.email)
    if (!userRecord) {
      throw new AuthServiceError('ব্যবহারকারী পাওয়া যায়নি।', {
        code: AUTH_STATUS.INVALID_CREDENTIALS,
        status: 401,
      })
    }
    return toPublicUser(userRecord)
  },

  async logout() {
    activeMockSession = null
  },

  async logoutAll() {
    activeMockSession = null
  },

  async getPasswordPolicy() {
    return null
  },

  async listSessions() {
    return { sessions: [] }
  },

  async revokeSession() {
    return { status: 'session_revoked' }
  },

  async linkGoogleAccount() {
    throw new AuthServiceError(
      'Google অ্যাকাউন্ট লিংক করতে সক্রিয় ব্যাকএন্ড API প্রয়োজন।',
      { code: AUTH_STATUS.GOOGLE_NOT_CONFIGURED, status: 501 }
    )
  },

  async updateAccountPassword({ currentPassword = null, newPassword }) {
    if (!activeMockSession) {
      throw new AuthServiceError('লগইন করা নেই।', {
        code: AUTH_STATUS.INVALID_CREDENTIALS,
        status: 401,
      })
    }
    const userRecord = usersByEmail.get(activeMockSession.email)
    if (!userRecord) {
      throw new AuthServiceError('ব্যবহারকারী পাওয়া যায়নি।', {
        code: AUTH_STATUS.INVALID_CREDENTIALS,
        status: 401,
      })
    }
    if (userRecord.password && userRecord.password !== currentPassword) {
      throw new AuthServiceError('বর্তমান পাসওয়ার্ডটি সঠিক নয়।', {
        code: AUTH_STATUS.INVALID_CREDENTIALS,
        status: 401,
        fieldErrors: { current_password: 'বর্তমান পাসওয়ার্ডটি সঠিক নয়।' },
      })
    }
    userRecord.password = newPassword
    return toPublicUser(userRecord)
  },
}
