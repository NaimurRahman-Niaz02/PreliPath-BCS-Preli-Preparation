import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Crown,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { AuthAlert } from '../components/authentication/AuthForm'
import PasswordField from '../components/authentication/PasswordField'
import AppShell from '../components/layout/AppShell'
import { useAuth } from '../hooks/useAuth'
import {
  cancelMySubscription,
  getMySubscription,
} from '../services/api/subscriptionService'
import { AuthServiceError } from '../services/auth/authAdapter'
import { authService } from '../services/auth/authService'
import { formatSubscriptionDate } from '../utils/subscriptionFormat'

export default function AccountPage() {
  const {
    user,
    updateAccountPassword,
    passwordPolicy: contextPolicy,
  } = useAuth()

  const [backendPolicy, setBackendPolicy] = useState(contextPolicy)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [passwordError, setPasswordError] = useState('')
  const [passwordSuccess, setPasswordSuccess] = useState('')
  const [isSavingPassword, setIsSavingPassword] = useState(false)

  const [subscriptionStatus, setSubscriptionStatus] = useState(null)
  const [isLoadingSubscription, setIsLoadingSubscription] = useState(true)
  const [subscriptionError, setSubscriptionError] = useState('')
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false)
  const [isCancellingSubscription, setIsCancellingSubscription] = useState(false)
  const [subscriptionActionSuccess, setSubscriptionActionSuccess] = useState('')
  const [subscriptionActionError, setSubscriptionActionError] = useState('')

  const hasPassword = Boolean(user?.has_password)
  const activePolicy = contextPolicy || backendPolicy
  const passwordHint =
    activePolicy?.description ||
    (activePolicy?.min_length
      ? `পাসওয়ার্ড কমপক্ষে ${activePolicy.min_length} অক্ষরের হতে হবে।`
      : '')

  const loadSubscriptionData = useCallback(async () => {
    setIsLoadingSubscription(true)
    setSubscriptionError('')
    try {
      const statusRes = await getMySubscription()
      setSubscriptionStatus(statusRes)
    } catch (error) {
      setSubscriptionError(
        error instanceof Error
          ? error.message
          : 'সাবস্ক্রিপশনের তথ্য লোড করা যায়নি।'
      )
    } finally {
      setIsLoadingSubscription(false)
    }
  }, [])

  useEffect(() => {
    loadSubscriptionData()
  }, [loadSubscriptionData])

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
      setPasswordSuccess(
        hasPassword
          ? 'আপনার পাসওয়ার্ড সফলভাবে আপডেট হয়েছে।'
          : 'আপনার পাসওয়ার্ড সফলভাবে তৈরি হয়েছে।'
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
        setPasswordError('পাসওয়ার্ড আপডেট করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
      }
    } finally {
      setIsSavingPassword(false)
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
      setConfirmCancelOpen(false)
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

  const isPro = Boolean(subscriptionStatus?.is_pro)
  const sub = subscriptionStatus?.subscription || null
  const isCancelledScheduled = isPro && Boolean(sub?.cancel_at_period_end)

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        {/* 1. Account Information */}
        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-sage/15 text-brand-forest">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-app-text sm:text-xl">
                  অ্যাকাউন্ট তথ্য
                </h1>
                <p className="mt-0.5 text-xs text-app-muted sm:text-sm">
                  আপনার প্রোফাইল ও প্রাথমিক অ্যাকাউন্ট বিবরণ।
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
                {user?.full_name || '—'}
              </p>
            </div>
            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <p className="text-xs text-app-muted">ইমেইল ঠিকানা</p>
              <p className="mt-1 break-all text-sm font-semibold text-app-text">
                {user?.email || '—'}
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

        {/* 2. Subscription Information */}
        <section
          id="subscription"
          className="scroll-mt-20 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  isPro
                    ? 'bg-brand-maroon/10 text-brand-maroon'
                    : 'bg-brand-sage/15 text-brand-forest'
                }`}
              >
                {isPro ? (
                  <Crown className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                )}
              </div>
              <div>
                <h2 className="text-base font-bold text-app-text sm:text-lg">
                  সাবস্ক্রিপশন তথ্য
                </h2>
                <p className="mt-0.5 text-xs text-app-muted">
                  আপনার বর্তমান প্ল্যান ও মেয়াদ সংক্রান্ত বিবরণ।
                </p>
              </div>
            </div>

            {!isLoadingSubscription && !subscriptionError && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                  isPro
                    ? isCancelledScheduled
                      ? 'bg-brand-cream text-brand-maroon'
                      : 'bg-brand-maroon text-white'
                    : 'bg-brand-sage/15 text-brand-forest'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isPro
                    ? isCancelledScheduled
                      ? 'প্রো (মেয়াদ শেষে বাতিল)'
                      : 'প্রো (সক্রিয়)'
                    : 'ফ্রি (Free)'}
                </span>
              </span>
            )}
          </div>

          {isLoadingSubscription ? (
            <div className="mt-5 flex items-center gap-2 text-xs text-app-muted">
              <Loader2
                className="h-4 w-4 animate-spin text-brand-forest"
                aria-hidden="true"
              />
              <span>সাবস্ক্রিপশনের তথ্য লোড হচ্ছে...</span>
            </div>
          ) : subscriptionError ? (
            <div className="mt-4 rounded-xl border border-app-error/30 bg-red-50 p-3.5 text-xs text-app-error">
              {subscriptionError}
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              {subscriptionActionSuccess && (
                <div className="rounded-xl border border-brand-sage/40 bg-brand-sage/10 p-3 text-xs font-medium text-brand-forest">
                  {subscriptionActionSuccess}
                </div>
              )}
              {subscriptionActionError && (
                <div className="rounded-xl border border-app-error/30 bg-red-50 p-3 text-xs font-medium text-app-error">
                  {subscriptionActionError}
                </div>
              )}

              {isPro && sub ? (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
                      <p className="text-xs text-app-muted">শুরুর তারিখ</p>
                      <p className="mt-1 text-sm font-semibold text-app-text">
                        {formatSubscriptionDate(sub.starts_at)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
                      <p className="text-xs text-app-muted">শেষের তারিখ</p>
                      <p className="mt-1 text-sm font-semibold text-app-text">
                        {formatSubscriptionDate(sub.ends_at)}
                      </p>
                    </div>
                  </div>

                  {isCancelledScheduled ? (
                    <div className="rounded-xl border border-brand-maroon/25 bg-brand-cream/45 p-4 text-xs leading-relaxed text-app-text">
                      <p className="font-bold text-brand-maroon">
                        সাবস্ক্রিপশন বাতিল নির্ধারিত হয়েছে
                      </p>
                      <p className="mt-1">
                        আপনার প্রো সুবিধা{' '}
                        <strong>{formatSubscriptionDate(sub.ends_at)}</strong> পর্যন্ত সক্রিয় থাকবে। মেয়াদ শেষে স্বয়ংক্রিয়ভাবে ফ্রি প্ল্যানে ফিরে যাবে।
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-app-border pt-4">
                      <p className="text-xs text-app-muted">
                        প্রয়োজনে মেয়াদ শেষ হওয়ার আগে সাবস্ক্রিপশন বাতিল করতে পারেন।
                      </p>
                      <button
                        type="button"
                        onClick={() => setConfirmCancelOpen(true)}
                        disabled={isCancellingSubscription}
                        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-brand-maroon/30 px-4 py-2 text-xs font-semibold text-brand-maroon transition hover:bg-brand-maroon/5 disabled:opacity-60"
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        <span>সাবস্ক্রিপশন বাতিল করুন</span>
                      </button>
                    </div>
                  )}

                  {confirmCancelOpen && (
                    <div
                      role="dialog"
                      aria-label="সাবস্ক্রিপশন বাতিলের নিশ্চয়তা"
                      className="rounded-xl border border-brand-maroon/35 bg-brand-cream/40 p-4"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0 text-brand-maroon"
                          aria-hidden="true"
                        />
                        <div className="space-y-2 text-xs text-app-text">
                          <p className="font-bold text-brand-maroon">
                            আপনি কি মেয়াদ শেষে প্রো বাতিল করতে চান?
                          </p>
                          <p>
                            বাতিল করলে আপনার প্রো সুবিধা{' '}
                            <strong>{formatSubscriptionDate(sub.ends_at)}</strong> পর্যন্ত চালু থাকবে এবং এরপর ফ্রি প্ল্যানে ফিরে আসবে।
                          </p>
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={handleCancelSubscription}
                              disabled={isCancellingSubscription}
                              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-brand-maroon px-3.5 py-1.5 text-xs font-semibold text-white"
                            >
                              {isCancellingSubscription && (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              )}
                              <span>হ্যাঁ, বাতিল করুন</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelOpen(false)}
                              disabled={isCancellingSubscription}
                              className="min-h-[36px] cursor-pointer rounded-lg border border-app-border bg-app-surface px-3.5 py-1.5 text-xs font-semibold text-app-text"
                            >
                              ফিরে যান
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-4 rounded-xl border border-app-border bg-app-bg p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-bold text-app-text">
                      বর্তমান প্ল্যান: Free (ফ্রি)
                    </p>
                    <p className="mt-1 text-xs text-app-muted">
                      সীমাহীন AI প্রশ্ন ব্যাখ্যা, দুর্বলতা বিশ্লেষণ ও স্টাডি প্ল্যান পেতে প্রো প্ল্যান দেখুন।
                    </p>
                  </div>

                  <Link
                    to="/plans"
                    className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-maroon/90 sm:text-sm"
                  >
                    <span>প্ল্যান পেজে যান</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 3. Password Update */}
        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-cream text-brand-maroon">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-app-text sm:text-lg">
                পাসওয়ার্ড আপডেট
              </h2>
              <p className="mt-0.5 text-xs text-app-muted">
                {hasPassword
                  ? 'নিরাপত্তার জন্য বর্তমান পাসওয়ার্ড যাচাই করে নতুন পাসওয়ার্ড সেট করুন।'
                  : 'আপনার অ্যাকাউন্টের জন্য একটি নতুন পাসওয়ার্ড তৈরি করুন।'}
              </p>
            </div>
          </div>

          {(passwordError || passwordSuccess) && (
            <div className="mt-4">
              <AuthAlert variant="success" message={passwordSuccess} />
              <AuthAlert variant="error" message={passwordError} />
            </div>
          )}

          <form
            onSubmit={handlePasswordSubmit}
            noValidate
            className="mt-5 space-y-3.5"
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

            <div className="pt-1">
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
                    ? 'পাসওয়ার্ড আপডেট করুন'
                    : 'পাসওয়ার্ড তৈরি করুন'}
                </span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </AppShell>
  )
}
