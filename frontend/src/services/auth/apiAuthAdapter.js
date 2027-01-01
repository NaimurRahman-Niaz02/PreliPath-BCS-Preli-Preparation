import { apiClient, ApiError } from '../api/apiClient.js'
import {
  AUTH_STATUS,
  AuthServiceError,
  extractFieldErrors,
  normalizeEmail,
} from './authAdapter.js'

function mapApiErrorToAuthError(error, fallbackEmail = null) {
  if (error instanceof AuthServiceError) {
    return error
  }
  if (!(error instanceof ApiError)) {
    return new AuthServiceError('প্রত্যাশিত সাড়া পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
  }

  if (error.code === 'NETWORK_ERROR') {
    return new AuthServiceError(
      'সার্ভারের সাথে সংযোগ করা যাচ্ছে না। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
      { code: AUTH_STATUS.NETWORK_ERROR, details: error.details }
    )
  }

  const payload =
    error.details && typeof error.details === 'object'
      ? error.details.detail && typeof error.details.detail === 'object' && !Array.isArray(error.details.detail)
        ? error.details.detail
        : error.details
      : {}
  const backendCode = payload.status || payload.code || error.code
  const fieldErrors = extractFieldErrors(error.details)
  const retryAfter =
    typeof payload.retry_after_seconds === 'number' ? payload.retry_after_seconds : null
  const email = typeof payload.email === 'string' ? payload.email : fallbackEmail

  if (error.status === 429 || backendCode === AUTH_STATUS.RATE_LIMITED) {
    return new AuthServiceError(
      retryAfter
        ? `অনেকবার চেষ্টা করা হয়েছে। অনুগ্রহ করে ${retryAfter} সেকেন্ড পর আবার চেষ্টা করুন।`
        : 'অনেকবার চেষ্টা করা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
      {
        code: AUTH_STATUS.RATE_LIMITED,
        status: error.status,
        retryAfterSeconds: retryAfter,
        email,
        details: payload,
      }
    )
  }

  if (backendCode === AUTH_STATUS.INVALID_CREDENTIALS) {
    return new AuthServiceError('ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।', {
      code: AUTH_STATUS.INVALID_CREDENTIALS,
      status: error.status,
      details: payload,
    })
  }

  if (backendCode === AUTH_STATUS.ACCOUNT_INACTIVE) {
    return new AuthServiceError(
      typeof payload.message === 'string' && payload.message
        ? payload.message
        : 'আপনার অ্যাকাউন্টটি নিষ্ক্রিয় রয়েছে। সহায়তার জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।',
      {
        code: AUTH_STATUS.ACCOUNT_INACTIVE,
        status: error.status,
        details: payload,
      }
    )
  }

  if (backendCode === AUTH_STATUS.ALREADY_VERIFIED || error.status === 409) {
    if (backendCode === AUTH_STATUS.ACCOUNT_LINKING_REQUIRED) {
      return new AuthServiceError(
        typeof payload.message === 'string' && payload.message
          ? payload.message
          : 'এই ইমেইল ঠিকানায় ইতিমধ্যেই একটি পাসওয়ার্ড অ্যাকাউন্ট রয়েছে। অনুগ্রহ করে পাসওয়ার্ড দিয়ে লগইন করে Google লিংক করুন।',
        {
          code: AUTH_STATUS.ACCOUNT_LINKING_REQUIRED,
          status: error.status,
          email,
          details: payload,
        }
      )
    }
    return new AuthServiceError(
      typeof payload.message === 'string' && payload.message
        ? payload.message
        : 'এই ইমেইল ঠিকানা দিয়ে ইতিমধ্যেই একটি যাচাইকৃত অ্যাকাউন্ট রয়েছে। অনুগ্রহ করে লগইন করুন।',
      {
        code: AUTH_STATUS.ALREADY_VERIFIED,
        status: error.status,
        email,
        details: payload,
      }
    )
  }

  if (backendCode === AUTH_STATUS.EMAIL_DELIVERY_FAILED) {
    return new AuthServiceError(
      typeof payload.message === 'string' && payload.message
        ? payload.message
        : 'যাচাইকরণ ইমেইল পাঠানো যায়নি। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
      {
        code: AUTH_STATUS.EMAIL_DELIVERY_FAILED,
        status: error.status,
        retryAfterSeconds: retryAfter,
        email,
        details: payload,
      }
    )
  }

  if (backendCode === AUTH_STATUS.GOOGLE_NOT_CONFIGURED) {
    return new AuthServiceError(
      typeof payload.message === 'string' && payload.message
        ? payload.message
        : 'Google সাইন-ইন সার্ভার কনফিগার করা হয়নি।',
      {
        code: AUTH_STATUS.GOOGLE_NOT_CONFIGURED,
        status: error.status,
        details: payload,
      }
    )
  }

  if (backendCode === AUTH_STATUS.TOKEN_EXPIRED) {
    return new AuthServiceError('লিংকটির মেয়াদ শেষ হয়েছে।', {
      code: AUTH_STATUS.TOKEN_EXPIRED,
      status: error.status,
      email,
      details: payload,
    })
  }

  if (backendCode === AUTH_STATUS.TOKEN_USED) {
    return new AuthServiceError('এই লিংকটি ইতিমধ্যে ব্যবহার করা হয়েছে।', {
      code: AUTH_STATUS.TOKEN_USED,
      status: error.status,
      email,
      details: payload,
    })
  }

  if (backendCode === AUTH_STATUS.TOKEN_INVALID) {
    return new AuthServiceError('লিংকটি সঠিক নয় বা বাতিল হয়ে গেছে।', {
      code: AUTH_STATUS.TOKEN_INVALID,
      status: error.status,
      email,
      details: payload,
    })
  }

  if (error.status === 422 || Object.keys(fieldErrors).length > 0) {
    return new AuthServiceError('অনুগ্রহ করে প্রদত্ত তথ্যগুলো যাচাই করে আবার চেষ্টা করুন।', {
      code: AUTH_STATUS.VALIDATION_ERROR,
      status: error.status,
      fieldErrors,
      details: payload,
    })
  }

  if (error.status === 401) {
    return new AuthServiceError('ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।', {
      code: AUTH_STATUS.INVALID_CREDENTIALS,
      status: error.status,
      details: payload,
    })
  }

  return new AuthServiceError(
    error.message || 'অনুরোধ সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    {
      code: backendCode,
      status: error.status,
      fieldErrors,
      retryAfterSeconds: retryAfter,
      email,
      details: payload,
    }
  )
}

function assertAuthenticatedResponse(data) {
  if (!data || typeof data !== 'object' || !data.access_token || !data.user) {
    throw new AuthServiceError(
      'সার্ভার থেকে পূর্ণাঙ্গ সেশন তথ্য পাওয়া যায়নি। অনুগ্রহ করে ব্যাকএন্ড সংযোগ পরীক্ষা করুন।',
      { code: AUTH_STATUS.INTEGRATION_ERROR, details: data }
    )
  }
  return {
    status: AUTH_STATUS.AUTHENTICATED,
    accessToken: data.access_token,
    tokenType: data.token_type || 'bearer',
    user: data.user,
    passwordPolicy: data.password_policy || null,
  }
}

export const apiAuthAdapter = {
  mode: 'api',

  async register({ fullName, email, targetBcsBatch, password }) {
    const normalizedEmail = normalizeEmail(email)
    try {
      const data = await apiClient.post(
        '/auth/register',
        {
          full_name: fullName.trim(),
          email: normalizedEmail,
          target_bcs_batch: targetBcsBatch.trim(),
          password,
        },
        { credentials: 'include', skipAuth: true }
      )

      if (data?.status === AUTH_STATUS.VERIFICATION_REQUIRED || !data?.access_token) {
        return {
          status: AUTH_STATUS.VERIFICATION_REQUIRED,
          email: data?.email || normalizedEmail,
          retryAfterSeconds:
            typeof data?.retry_after_seconds === 'number' ? data.retry_after_seconds : 60,
          message: data?.message || null,
          emailDeliveryStatus: data?.email_delivery_status || null,
          passwordPolicy: data?.password_policy || null,
        }
      }

      return assertAuthenticatedResponse(data)
    } catch (error) {
      throw mapApiErrorToAuthError(error, normalizedEmail)
    }
  },

  async login({ email, password }) {
    const normalizedEmail = normalizeEmail(email)
    try {
      const data = await apiClient.post(
        '/auth/login',
        {
          email: normalizedEmail,
          password,
        },
        { credentials: 'include', skipAuth: true }
      )

      if (data?.status === AUTH_STATUS.VERIFICATION_REQUIRED) {
        return {
          status: AUTH_STATUS.VERIFICATION_REQUIRED,
          email: data?.email || normalizedEmail,
          retryAfterSeconds:
            typeof data?.retry_after_seconds === 'number' ? data.retry_after_seconds : 0,
          message: data?.message || null,
          emailDeliveryStatus: data?.email_delivery_status || null,
        }
      }

      return assertAuthenticatedResponse(data)
    } catch (error) {
      throw mapApiErrorToAuthError(error, normalizedEmail)
    }
  },

  async googleLogin({ idToken }) {
    try {
      const data = await apiClient.post(
        '/auth/google',
        { id_token: idToken },
        { credentials: 'include', skipAuth: true }
      )
      return assertAuthenticatedResponse(data)
    } catch (error) {
      throw mapApiErrorToAuthError(error)
    }
  },

  async verifyEmail({ token }) {
    try {
      const data = await apiClient.post(
        '/auth/verify-email',
        { token },
        { credentials: 'include', skipAuth: true }
      )
      return assertAuthenticatedResponse(data)
    } catch (error) {
      throw mapApiErrorToAuthError(error)
    }
  },

  async resendVerification({ email }) {
    const normalizedEmail = normalizeEmail(email)
    try {
      const data = await apiClient.post(
        '/auth/resend-verification',
        { email: normalizedEmail },
        { credentials: 'include', skipAuth: true }
      )
      return {
        status: data?.status || AUTH_STATUS.VERIFICATION_REQUIRED,
        email: data?.email || normalizedEmail,
        retryAfterSeconds:
          typeof data?.retry_after_seconds === 'number' ? data.retry_after_seconds : 60,
        message: data?.message || null,
      }
    } catch (error) {
      throw mapApiErrorToAuthError(error, normalizedEmail)
    }
  },

  async forgotPassword({ email }) {
    const normalizedEmail = normalizeEmail(email)
    try {
      const data = await apiClient.post(
        '/auth/forgot-password',
        { email: normalizedEmail },
        { credentials: 'include', skipAuth: true }
      )
      return {
        status: data?.status || AUTH_STATUS.PASSWORD_RESET_EMAIL_SENT,
        message: data?.message || null,
      }
    } catch (error) {
      throw mapApiErrorToAuthError(error, normalizedEmail)
    }
  },

  async resetPassword({ token, newPassword }) {
    try {
      const data = await apiClient.post(
        '/auth/reset-password',
        { token, new_password: newPassword },
        { credentials: 'include', skipAuth: true }
      )
      return assertAuthenticatedResponse(data)
    } catch (error) {
      throw mapApiErrorToAuthError(error)
    }
  },

  async refreshSession() {
    try {
      const data = await apiClient.post(
        '/auth/refresh',
        {},
        { credentials: 'include', skipAuth: true, skipRefreshRetry: true }
      )
      return assertAuthenticatedResponse(data)
    } catch (error) {
      throw mapApiErrorToAuthError(error)
    }
  },

  async getCurrentUser() {
    try {
      const data = await apiClient.get('/auth/me', {
        credentials: 'include',
      })
      return data?.user || data
    } catch (error) {
      throw mapApiErrorToAuthError(error)
    }
  },

  async logout() {
    try {
      await apiClient.post('/auth/logout', {}, { credentials: 'include' })
    } catch (error) {
      throw mapApiErrorToAuthError(error)
    }
  },

  async logoutAll() {
    try {
      await apiClient.post('/auth/logout-all', {}, { credentials: 'include' })
    } catch (error) {
      throw mapApiErrorToAuthError(error)
    }
  },

  async getPasswordPolicy() {
    try {
      return await apiClient.get('/auth/password-policy', { skipAuth: true })
    } catch {
      return null
    }
  },

  async listSessions() {
    try {
      return await apiClient.get('/auth/sessions', { credentials: 'include' })
    } catch (error) {
      throw mapApiErrorToAuthError(error)
    }
  },

  async revokeSession(sessionId) {
    try {
      return await apiClient.delete(`/auth/sessions/${encodeURIComponent(sessionId)}`, {
        credentials: 'include',
      })
    } catch (error) {
      throw mapApiErrorToAuthError(error)
    }
  },

  async linkGoogleAccount({ idToken }) {
    try {
      return await apiClient.post(
        '/auth/link/google',
        { id_token: idToken },
        { credentials: 'include' }
      )
    } catch (error) {
      throw mapApiErrorToAuthError(error)
    }
  },

  async updateAccountPassword({ currentPassword = null, newPassword }) {
    try {
      const payload = { new_password: newPassword }
      if (currentPassword) {
        payload.current_password = currentPassword
      }
      const data = await apiClient.post('/auth/password', payload, {
        credentials: 'include',
      })
      return data?.user || data
    } catch (error) {
      throw mapApiErrorToAuthError(error)
    }
  },
}
