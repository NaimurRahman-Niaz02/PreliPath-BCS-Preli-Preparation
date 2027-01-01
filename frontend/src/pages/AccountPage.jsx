import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  KeyRound,
  Laptop,
  Loader2,
  Mail,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { AuthAlert } from '../components/authentication/AuthForm'
import GoogleAuthButton from '../components/authentication/GoogleAuthButton'
import PasswordField from '../components/authentication/PasswordField'
import AppShell from '../components/layout/AppShell'
import SubscriptionCard from '../components/subscription/SubscriptionCard'
import TransactionHistory from '../components/subscription/TransactionHistory'
import { useAuth } from '../hooks/useAuth'
import {
  cancelMySubscription,
  createCheckout,
  getMySubscription,
  getMyTransactions,
  getSubscriptionPlans,
} from '../services/api/subscriptionService'
import { AuthServiceError } from '../services/auth/authAdapter'
import { authService } from '../services/auth/authService'

export default function AccountPage() {
  const navigate = useNavigate()
  const {
    user,
    authProviders,
    forgotPassword,
    updateAccountPassword,
    linkGoogleAccount,
    logoutAll,
    passwordPolicy: contextPolicy,
  } = useAuth()

  const [backendPolicy, setBackendPolicy] = useState(contextPolicy)
  const [showPasswordForm, setShowPasswordForm] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [passwordError, setPasswordError] = useState('')
  const [passwordSuccess, setPasswordSuccess] = useState('')
  const [isSavingPassword, setIsSavingPassword] = useState(false)
  const [isSendingResetEmail, setIsSendingResetEmail] = useState(false)

  const [linkStatus, setLinkStatus] = useState('')
  const [linkError, setLinkError] = useState('')
  const [isLinkingGoogle, setIsLinkingGoogle] = useState(false)

  const [sessions, setSessions] = useState([])
  const [isLoadingSessions, setIsLoadingSessions] = useState(true)
  const [sessionsError, setSessionsError] = useState('')
  const [revokingId, setRevokingId] = useState(null)

  const [subscriptionStatus, setSubscriptionStatus] = useState(null)
  const [plans, setPlans] = useState([])
  const [transactions, setTransactions] = useState([])
  const [selectedBilling, setSelectedBilling] = useState('monthly')
  const [isLoadingSubscription, setIsLoadingSubscription] = useState(true)
  const [subscriptionError, setSubscriptionError] = useState('')
  const [isLoadingTransactions, setIsLoadingTransactions] = useState(true)
  const [transactionsError, setTransactionsError] = useState('')
  const [isCreatingCheckout, setIsCreatingCheckout] = useState(false)
  const [isCancellingSubscription, setIsCancellingSubscription] = useState(false)
  const [subscriptionActionSuccess, setSubscriptionActionSuccess] = useState('')
  const [subscriptionActionError, setSubscriptionActionError] = useState('')

  const hasPassword = Boolean(user?.has_password)
  const hasGoogle = authProviders.includes('google')
  const activePolicy = contextPolicy || backendPolicy
  const passwordHint =
    activePolicy?.description ||
    (activePolicy?.min_length
      ? `পাসওয়ার্ড কমপক্ষে ${activePolicy.min_length} অক্ষরের হতে হবে।`
      : '')

  const loadSessions = useCallback(async () => {
    setIsLoadingSessions(true)
    setSessionsError('')
    try {
      const data = await authService.listSessions()
      setSessions(Array.isArray(data?.sessions) ? data.sessions : [])
    } catch (error) {
      setSessionsError(
        error instanceof Error
          ? error.message
          : 'সেশন তালিকা লোড করা যায়নি।'
      )
    } finally {
      setIsLoadingSessions(false)
    }
  }, [])

  const loadSubscriptionData = useCallback(async () => {
    setIsLoadingSubscription(true)
    setIsLoadingTransactions(true)
    setSubscriptionError('')
    setTransactionsError('')

    try {
      const [statusRes, plansRes, txRes] = await Promise.all([
        getMySubscription(),
        getSubscriptionPlans(),
        getMyTransactions(),
      ])
      setSubscriptionStatus(statusRes)
      setPlans(Array.isArray(plansRes?.plans) ? plansRes.plans : [])
      setTransactions(Array.isArray(txRes?.transactions) ? txRes.transactions : [])
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'সাবস্ক্রিপশনের তথ্য লোড করা যায়নি।'
      setSubscriptionError(message)
      setTransactionsError(message)
    } finally {
      setIsLoadingSubscription(false)
      setIsLoadingTransactions(false)
    }
  }, [])

  useEffect(() => {
    loadSessions()
    loadSubscriptionData()
  }, [loadSessions, loadSubscriptionData])

  useEffect(() => {
    let active = true
    if (!contextPolicy) {
      authService.getPasswordPolicy().then((policy) => {
        if (active && policy) {
          setBackendPolicy(policy)
        }
      })
    }
    return () => {
      active = false
    }
  }, [contextPolicy])

  const handlePasswordSubmit = async (event) => {
    event.preventDefault()
    setPasswordError('')
    setPasswordSuccess('')

    const errors = {}
    if (hasPassword && !currentPassword) {
      errors.currentPassword = 'বর্তমান পাসওয়ার্ড লিখুন।'
    }
    if (!newPassword) {
      errors.newPassword = 'নতুন পাসওয়ার্ড লিখুন।'
    } else if (
      activePolicy?.min_length &&
      newPassword.length < activePolicy.min_length
    ) {
      errors.newPassword = `পাসওয়ার্ড কমপক্ষে ${activePolicy.min_length} অক্ষরের হতে হবে।`
    }
    if (!confirmPassword) {
      errors.confirmPassword = 'নতুন পাসওয়ার্ড নিশ্চিত করুন।'
    } else if (newPassword !== confirmPassword) {
      errors.confirmPassword = 'পাসওয়ার্ড দুটি মিলছে না।'
    }

    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) {
      return
    }

    setIsSavingPassword(true)
    try {
      await updateAccountPassword({
        currentPassword: hasPassword ? currentPassword : null,
        newPassword,
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setShowPasswordForm(false)
      setPasswordSuccess(
        hasPassword
          ? 'আপনার পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে।'
          : 'আপনার পাসওয়ার্ড সফলভাবে তৈরি হয়েছে। এখন Google এবং ইমেইল-পাসওয়ার্ড—দুইভাবেই লগইন করতে পারবেন।'
      )
    } catch (error) {
      if (error instanceof AuthServiceError) {
        if (error.fieldErrors && Object.keys(error.fieldErrors).length > 0) {
          setFieldErrors((prev) => ({
            ...prev,
            currentPassword:
              error.fieldErrors.current_password || prev.currentPassword,
            newPassword: error.fieldErrors.new_password || prev.newPassword,
          }))
        }
        setPasswordError(error.message)
      } else {
        setPasswordError('পাসওয়ার্ড সংরক্ষণ করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
      }
    } finally {
      setIsSavingPassword(false)
    }
  }

  const handleSendPasswordEmail = async () => {
    if (!user?.email) {
      return
    }
    setPasswordError('')
    setPasswordSuccess('')
    setIsSendingResetEmail(true)
    try {
      await forgotPassword(user.email)
      setPasswordSuccess(
        `${user.email} ঠিকানায় পাসওয়ার্ড ${hasPassword ? 'পরিবর্তনের' : 'তৈরির'} লিংক পাঠানো হয়েছে।`
      )
    } catch (error) {
      setPasswordError(
        error instanceof Error
          ? error.message
          : 'ইমেইল পাঠানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
      )
    } finally {
      setIsSendingResetEmail(false)
    }
  }

  const handleLinkGoogleToken = useCallback(
    async (idToken) => {
      setLinkError('')
      setLinkStatus('')
      setIsLinkingGoogle(true)
      try {
        await linkGoogleAccount(idToken)
        setLinkStatus('Google অ্যাকাউন্ট সফলভাবে যুক্ত হয়েছে।')
      } catch (error) {
        setLinkError(
          error instanceof Error
            ? error.message
            : 'Google অ্যাকাউন্ট যুক্ত করা যায়নি।'
        )
      } finally {
        setIsLinkingGoogle(false)
      }
    },
    [linkGoogleAccount]
  )

  const handleRevokeSession = async (sessionId, isCurrent) => {
    setRevokingId(sessionId)
    try {
      await authService.revokeSession(sessionId)
      if (isCurrent) {
        navigate('/login', { replace: true })
        return
      }
      await loadSessions()
    } catch (error) {
      setSessionsError(
        error instanceof Error ? error.message : 'সেশন বাতিল করা যায়নি।'
      )
    } finally {
      setRevokingId(null)
    }
  }

  const handleLogoutAll = async () => {
    await logoutAll()
    navigate('/login', { replace: true })
  }

  const handleStartUpgrade = async (billingCycle) => {
    setSubscriptionActionError('')
    setSubscriptionActionSuccess('')
    setIsCreatingCheckout(true)
    try {
      const session = await createCheckout({
        planCode: 'PRO',
        billingCycle,
      })
      navigate(`/checkout/${session.id}`)
    } catch (error) {
      setSubscriptionActionError(
        error instanceof Error
          ? error.message
          : 'সিমুলেটেড চেকআউট শুরু করা যায়নি।'
      )
    } finally {
      setIsCreatingCheckout(false)
    }
  }

  const handleCancelSubscription = async () => {
    setSubscriptionActionError('')
    setSubscriptionActionSuccess('')
    setIsCancellingSubscription(true)
    try {
      const res = await cancelMySubscription()
      setSubscriptionStatus(res.subscription_status)
      setSubscriptionActionSuccess(res.message)
      await loadSubscriptionData()
    } catch (error) {
      setSubscriptionActionError(
        error instanceof Error
          ? error.message
          : 'সাবস্ক্রিপশন বাতিল করা যায়নি।'
      )
    } finally {
      setIsCancellingSubscription(false)
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-sage/15 text-brand-forest">
                <UserCheck className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-app-text">
                  অ্যাকাউন্ট ও নিরাপত্তা
                </h1>
                <p className="mt-0.5 text-sm text-app-muted">
                  আপনার প্রোফাইল, লগইন মাধ্যম এবং পাসওয়ার্ড পরিচালনা করুন।
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-cream px-3 py-1 text-xs font-semibold text-brand-maroon">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{user?.role === 'admin' ? 'অ্যাডমিন' : 'শিক্ষার্থী'}</span>
            </span>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <p className="text-xs text-app-muted">পূর্ণ নাম</p>
              <p className="mt-1 text-sm font-semibold text-app-text">
                {user?.full_name}
              </p>
            </div>
            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <p className="text-xs text-app-muted">ইমেইল ঠিকানা</p>
              <p className="mt-1 break-all text-sm font-semibold text-app-text">
                {user?.email}
              </p>
            </div>
            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <p className="text-xs text-app-muted">লক্ষ্য বিসিএস ব্যাচ</p>
              <p className="mt-1 text-sm font-semibold text-app-text">
                {user?.target_bcs_batch || 'নির্ধারিত নয়'}
              </p>
            </div>
          </div>
        </section>

        <section id="subscription" className="scroll-mt-20 space-y-4">
          <SubscriptionCard
            subscriptionStatus={subscriptionStatus}
            plans={plans}
            selectedBilling={selectedBilling}
            onChangeBilling={setSelectedBilling}
            onStartUpgrade={handleStartUpgrade}
            onConfirmCancelSubscription={handleCancelSubscription}
            isLoading={isLoadingSubscription}
            isCreatingCheckout={isCreatingCheckout}
            isCancelling={isCancellingSubscription}
            errorMessage={subscriptionError}
            actionSuccess={subscriptionActionSuccess}
            actionError={subscriptionActionError}
          />

          <TransactionHistory
            transactions={transactions}
            isLoading={isLoadingTransactions}
            errorMessage={transactionsError}
          />
        </section>

        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
          <h2 className="text-base font-bold text-app-text">
            সংযুক্ত লগইন মাধ্যম (Auth Providers)
          </h2>
          <p className="mt-1 text-xs text-app-muted">
            আপনার PreliPath অ্যাকাউন্টের সাথে যুক্ত প্রমাণীকরণ পদ্ধতিগুলো।
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-xl border border-app-border bg-app-bg p-4">
              <div>
                <p className="text-sm font-semibold text-app-text">
                  ইমেইল ও পাসওয়ার্ড
                </p>
                <p className="text-xs text-app-muted">
                  {hasPassword ? 'সক্রিয়' : 'পাসওয়ার্ড তৈরি করা হয়নি'}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  hasPassword
                    ? 'bg-brand-sage/15 text-brand-forest'
                    : 'bg-brand-cream text-brand-maroon'
                }`}
              >
                {hasPassword && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{hasPassword ? 'যুক্ত' : 'অযুক্ত'}</span>
              </span>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-app-border bg-app-bg p-4">
              <div>
                <p className="text-sm font-semibold text-app-text">Google</p>
                <p className="text-xs text-app-muted">
                  {hasGoogle ? 'Google অ্যাকাউন্ট যুক্ত' : 'এখনো যুক্ত করা হয়নি'}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  hasGoogle
                    ? 'bg-brand-sage/15 text-brand-forest'
                    : 'bg-app-surface text-app-muted border border-app-border'
                }`}
              >
                {hasGoogle && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{hasGoogle ? 'যুক্ত' : 'অযুক্ত'}</span>
              </span>
            </div>
          </div>

          {!hasGoogle && (
            <div className="mt-4 space-y-3 rounded-xl border border-app-border bg-app-bg/60 p-4">
              <p className="text-xs font-medium text-app-text">
                এক ক্লিকে লগইন করতে আপনার Google অ্যাকাউন্ট যুক্ত করুন:
              </p>
              <AuthAlert variant="success" message={linkStatus} />
              <AuthAlert variant="error" message={linkError} />
              <div className="max-w-xs">
                <GoogleAuthButton
                  onSuccessToken={handleLinkGoogleToken}
                  onError={(err) => setLinkError(err.message)}
                  disabled={isLinkingGoogle}
                />
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-cream text-brand-maroon">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-app-text">
                  পাসওয়ার্ড ব্যবস্থাপনা
                </h2>
                <p className="mt-0.5 text-xs text-app-muted">
                  {hasPassword
                    ? 'বর্তমান পাসওয়ার্ড যাচাই করে নতুন পাসওয়ার্ড সেট করুন অথবা ইমেইলে রিসেট লিংক নিন।'
                    : 'আপনি Google দিয়ে অ্যাকাউন্ট খুলেছেন। চাইলে সরাসরি পাসওয়ার্ড তৈরি করুন অথবা ইমেইলে লিংক নিন।'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowPasswordForm((prev) => !prev)
                  setPasswordError('')
                  setPasswordSuccess('')
                  setFieldErrors({})
                }}
                className="min-h-[40px] cursor-pointer rounded-xl bg-brand-forest px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-brand-forest/90"
              >
                {showPasswordForm
                  ? 'বন্ধ করুন'
                  : hasPassword
                    ? 'পাসওয়ার্ড পরিবর্তন করুন'
                    : 'পাসওয়ার্ড তৈরি করুন'}
              </button>

              <button
                type="button"
                onClick={handleSendPasswordEmail}
                disabled={isSendingResetEmail}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-app-border bg-app-surface px-3.5 py-2 text-xs font-semibold text-app-text transition hover:bg-app-bg disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSendingResetEmail ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {hasPassword
                    ? 'ইমেইলে রিসেট লিংক পাঠান'
                    : 'ইমেইলে পাসওয়ার্ড লিংক পাঠান'}
                </span>
              </button>
            </div>
          </div>

          {(passwordError || passwordSuccess) && (
            <div className="mt-4">
              <AuthAlert variant="success" message={passwordSuccess} />
              <AuthAlert variant="error" message={passwordError} />
            </div>
          )}

          {showPasswordForm && (
            <form
              onSubmit={handlePasswordSubmit}
              noValidate
              className="mt-4 space-y-3.5 border-t border-app-border pt-4"
            >
              {hasPassword && (
                <PasswordField
                  id="currentPassword"
                  label="বর্তমান পাসওয়ার্ড"
                  value={currentPassword}
                  onChange={(event) => {
                    setCurrentPassword(event.target.value)
                    setFieldErrors((prev) => ({ ...prev, currentPassword: '' }))
                    setPasswordError('')
                  }}
                  placeholder="আপনার বর্তমান পাসওয়ার্ড লিখুন"
                  autoComplete="current-password"
                  error={fieldErrors.currentPassword}
                  disabled={isSavingPassword}
                />
              )}

              <PasswordField
                id="accountNewPassword"
                label={hasPassword ? 'নতুন পাসওয়ার্ড' : 'পাসওয়ার্ড'}
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value)
                  setFieldErrors((prev) => ({ ...prev, newPassword: '' }))
                  setPasswordError('')
                }}
                placeholder="নতুন পাসওয়ার্ড লিখুন"
                autoComplete="new-password"
                hint={passwordHint}
                error={fieldErrors.newPassword}
                disabled={isSavingPassword}
              />

              <PasswordField
                id="accountConfirmPassword"
                label="পাসওয়ার্ড নিশ্চিত করুন"
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value)
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }))
                  setPasswordError('')
                }}
                placeholder="নতুন পাসওয়ার্ডটি পুনরায় লিখুন"
                autoComplete="new-password"
                error={fieldErrors.confirmPassword}
                disabled={isSavingPassword}
              />

              <button
                type="submit"
                disabled={isSavingPassword}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/92 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {isSavingPassword && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>
                  {hasPassword
                    ? 'নতুন পাসওয়ার্ড সংরক্ষণ করুন'
                    : 'পাসওয়ার্ড তৈরি করুন'}
                </span>
              </button>
            </form>
          )}
        </section>

        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-app-text">
                ডিভাইস সেশনসমূহ
              </h2>
              <p className="mt-0.5 text-xs text-app-muted">
                আপনার অ্যাকাউন্টে লগইন থাকা ডিভাইসগুলো পরিচালনা করুন।
              </p>
            </div>

            <button
              type="button"
              onClick={handleLogoutAll}
              className="min-h-[38px] cursor-pointer rounded-xl border border-brand-maroon/25 px-3.5 py-1.5 text-xs font-semibold text-brand-maroon transition hover:bg-brand-maroon/5"
            >
              সকল ডিভাইস থেকে লগআউট
            </button>
          </div>

          <div className="mt-4">
            <AuthAlert variant="error" message={sessionsError} />
          </div>

          {isLoadingSessions ? (
            <div className="mt-4 flex items-center gap-2 text-xs text-app-muted">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>সেশন তালিকা লোড হচ্ছে...</span>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {sessions
                .filter((session) => !session.revoked_at)
                .map((session) => (
                  <div
                    key={session.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-app-border bg-app-bg p-3.5"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <Laptop
                        className="mt-0.5 h-4 w-4 shrink-0 text-brand-forest"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-xs font-semibold text-app-text sm:text-sm">
                            {session.device_info || session.user_agent || 'ওয়েব ব্রাউজার'}
                          </p>
                          {session.is_current && (
                            <span className="rounded-full bg-brand-sage/15 px-2 py-0.5 text-[11px] font-semibold text-brand-forest">
                              বর্তমান ডিভাইস
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-app-muted">
                          IP: {session.ip_address || 'অজানা'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRevokeSession(session.id, session.is_current)}
                      disabled={revokingId === session.id}
                      className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-app-border bg-app-surface px-2.5 py-1 text-xs font-medium text-brand-maroon transition hover:bg-brand-maroon/5 disabled:opacity-60"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>বাতিল করুন</span>
                    </button>
                  </div>
                ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  )
}
