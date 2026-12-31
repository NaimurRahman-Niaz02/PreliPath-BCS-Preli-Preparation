import assert from 'node:assert/strict'
import test from 'node:test'
import { apiClient, configureAuthClient } from '../src/services/api/apiClient.js'
import {
  AUTH_STATUS,
  AuthServiceError,
  extractFieldErrors,
  isValidEmailFormat,
  maskEmailAddress,
  normalizeEmail,
} from '../src/services/auth/authAdapter.js'
import { mockAuthAdapter } from '../src/services/auth/mockAuthAdapter.js'

test('email normalization, validation, masking, and field error extraction', () => {
  assert.equal(normalizeEmail('  Rahim@Example.COM '), 'rahim@example.com')
  assert.equal(isValidEmailFormat('rahim@gmail.com'), true)
  assert.equal(isValidEmailFormat('invalid-email'), false)
  assert.equal(maskEmailAddress('rahim@gmail.com'), 'ra***@gmail.com')

  const extracted = extractFieldErrors({
    detail: [{ loc: ['body', 'email'], msg: 'Invalid email' }],
    errors: { password: ['Too short'] },
  })
  assert.deepEqual(extracted, {
    email: 'Invalid email',
    password: 'Too short',
  })
})

test('pending registration lifecycle, verification, login, and password recovery', async () => {
  const email = 'rahim.test@gmail.com'

  // 1. Register creates pending registration, NOT an authenticated user
  const reg1 = await mockAuthAdapter.register({
    fullName: 'Rahim Ahmed',
    email: '  RAHIM.TEST@GMAIL.COM ',
    targetBcsBatch: '৫০তম বিসিএস',
    password: 'Password123!',
  })
  assert.equal(reg1.status, AUTH_STATUS.VERIFICATION_REQUIRED)
  assert.equal(reg1.email, email)
  assert.ok(reg1.devPreviewPath.includes('/verify-email?token='))

  // Unverified registration must NOT authenticate session
  await assert.rejects(() => mockAuthAdapter.getCurrentUser(), AuthServiceError)

  // 2. Re-registering same pending email returns verification_required
  const reg2 = await mockAuthAdapter.register({
    fullName: 'Rahim Ahmed',
    email,
    targetBcsBatch: '৫০তম বিসিএস',
    password: 'Password123!',
  })
  assert.equal(reg2.status, AUTH_STATUS.VERIFICATION_REQUIRED)

  // 3. Logging in with pending email also returns verification_required
  const loginPending = await mockAuthAdapter.login({
    email,
    password: 'WrongPassword!',
  })
  assert.equal(loginPending.status, AUTH_STATUS.VERIFICATION_REQUIRED)

  // 4. Resend respects 60s cooldown
  await assert.rejects(
    () => mockAuthAdapter.resendVerification({ email }),
    (err) => err instanceof AuthServiceError && err.code === AUTH_STATUS.RATE_LIMITED
  )

  // 5. Invalid token rejected
  await assert.rejects(
    () => mockAuthAdapter.verifyEmail({ token: 'bad_token' }),
    (err) => err instanceof AuthServiceError && err.code === AUTH_STATUS.TOKEN_INVALID
  )

  // 6. Valid verification creates user & authenticates session
  const token = new URL(`http://localhost${reg1.devPreviewPath}`).searchParams.get('token')
  const verified = await mockAuthAdapter.verifyEmail({ token })
  assert.equal(verified.status, AUTH_STATUS.AUTHENTICATED)
  assert.ok(verified.accessToken)
  assert.equal(verified.user.email, email)
  assert.equal(verified.user.role, 'student')

  // 7. Re-using verification token rejected as used
  await assert.rejects(
    () => mockAuthAdapter.verifyEmail({ token }),
    (err) => err instanceof AuthServiceError && err.code === AUTH_STATUS.TOKEN_USED
  )

  // 8. Logout clears session, then login validates credentials
  await mockAuthAdapter.logout()
  await assert.rejects(() => mockAuthAdapter.getCurrentUser(), AuthServiceError)

  await assert.rejects(
    () => mockAuthAdapter.login({ email, password: 'WrongPassword!' }),
    (err) => err instanceof AuthServiceError && err.code === AUTH_STATUS.INVALID_CREDENTIALS
  )

  const loggedIn = await mockAuthAdapter.login({ email, password: 'Password123!' })
  assert.equal(loggedIn.status, AUTH_STATUS.AUTHENTICATED)

  // 9. Forgot password returns generic status for both unknown and registered emails
  const forgotUnknown = await mockAuthAdapter.forgotPassword({
    email: 'unknown@example.com',
  })
  assert.equal(forgotUnknown.status, AUTH_STATUS.PASSWORD_RESET_EMAIL_SENT)
  assert.equal(forgotUnknown.devPreviewPath, null)

  const forgotKnown = await mockAuthAdapter.forgotPassword({ email })
  assert.equal(forgotKnown.status, AUTH_STATUS.PASSWORD_RESET_EMAIL_SENT)
  assert.ok(forgotKnown.devPreviewPath.includes('/reset-password?token='))

  // 10. Reset password updates password AND establishes fresh authenticated session
  const resetToken = new URL(`http://localhost${forgotKnown.devPreviewPath}`).searchParams.get('token')
  const resetResult = await mockAuthAdapter.resetPassword({
    token: resetToken,
    newPassword: 'NewPassword456!',
  })
  assert.equal(resetResult.status, AUTH_STATUS.AUTHENTICATED)
  assert.ok(resetResult.accessToken)
  assert.equal(resetResult.user.email, email)

  // 11. Re-using reset token fails
  await assert.rejects(
    () => mockAuthAdapter.resetPassword({ token: resetToken, newPassword: 'AnotherPassword!' }),
    (err) => err instanceof AuthServiceError && err.code === AUTH_STATUS.TOKEN_USED
  )

  // 12. Old password fails, new password succeeds
  await mockAuthAdapter.logout()
  await assert.rejects(
    () => mockAuthAdapter.login({ email, password: 'Password123!' }),
    (err) => err instanceof AuthServiceError && err.code === AUTH_STATUS.INVALID_CREDENTIALS
  )
  const relogin = await mockAuthAdapter.login({ email, password: 'NewPassword456!' })
  assert.equal(relogin.status, AUTH_STATUS.AUTHENTICATED)

  // 13. Google login is never faked in mock mode
  await assert.rejects(
    () => mockAuthAdapter.googleLogin({ idToken: 'fake' }),
    (err) => err instanceof AuthServiceError && err.code === AUTH_STATUS.GOOGLE_NOT_CONFIGURED
  )
})

test('apiClient uses single-flight refresh on concurrent 401 responses', async () => {
  const originalFetch = globalThis.fetch
  let currentToken = 'expired_token'
  let refreshCalls = 0
  let protectedCalls = 0

  configureAuthClient({
    getAccessToken: () => currentToken,
    onUnauthorized: async () => {
      refreshCalls += 1
      await new Promise((resolve) => setTimeout(resolve, 20))
      currentToken = 'fresh_token'
      return currentToken
    },
  })

  globalThis.fetch = async (_url, options) => {
    protectedCalls += 1
    const authHeader = options.headers.Authorization
    if (authHeader === 'Bearer expired_token') {
      return new Response(JSON.stringify({ detail: 'Token expired' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  try {
    const [res1, res2] = await Promise.all([
      apiClient.get('/protected/one'),
      apiClient.get('/protected/two'),
    ])
    assert.deepEqual(res1, { ok: true })
    assert.deepEqual(res2, { ok: true })
    assert.equal(refreshCalls, 1)
    assert.equal(protectedCalls, 4)
  } finally {
    globalThis.fetch = originalFetch
    configureAuthClient({ getAccessToken: () => null, onUnauthorized: null })
  }
})
