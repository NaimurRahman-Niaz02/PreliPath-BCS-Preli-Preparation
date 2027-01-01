import { useEffect, useState } from 'react'
import { ArrowLeft, Loader2, Mail, RefreshCw } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AuthAlert } from '../../components/authentication/AuthForm'
import AuthLayout from '../../components/authentication/AuthLayout'
import { useAuth } from '../../hooks/useAuth'
import {
  AUTH_STATUS,
  AuthServiceError,
  isValidEmailFormat,
  maskEmailAddress,
  normalizeEmail,
} from '../../services/auth/authAdapter'

export default function CheckEmail() {
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const {
    pendingVerification,
    resendVerification,
    clearPendingVerification,
    authMode,
  } = useAuth()

  const initialEmail = normalizeEmail(
    pendingVerification?.email ||
      location.state?.email ||
      searchParams.get('email') ||
      ''
  )

  const [emailInput, setEmailInput] = useState(initialEmail)
  const [showFullEmail, setShowFullEmail] = useState(true)
  const [cooldownSeconds, setCooldownSeconds] = useState(() => {
    if (!pendingVerification?.availableAt) {
      return 0
    }
    const diff = Math.ceil((pendingVerification.availableAt - Date.now()) / 1000)
    return diff > 0 ? diff : 0
  })
  const [isResending, setIsResending] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [isExpiredPending, setIsExpiredPending] = useState(false)

  useEffect(() => {
    if (pendingVerification?.email) {
      setEmailInput(pendingVerification.email)
    }
    if (pendingVerification?.availableAt) {
      const diff = Math.ceil((pendingVerification.availableAt - Date.now()) / 1000)
      setCooldownSeconds(diff > 0 ? diff : 0)
    }
  }, [pendingVerification])

  useEffect(() => {
    if (cooldownSeconds <= 0) {
      return undefined
    }
    const timerId = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timerId)
  }, [cooldownSeconds])

  const targetEmail = normalizeEmail(pendingVerification?.email || emailInput)
  const isDevMock = import.meta.env.DEV && authMode === 'mock'

  const handleResend = async (event) => {
    event?.preventDefault()
    setStatusMessage('')
    setErrorMessage('')
    setIsExpiredPending(false)

    if (!isValidEmailFormat(targetEmail)) {
      setErrorMessage('যাচাইকরণ লিংক পুনরায় পাঠাতে একটি সঠিক ইমেইল ঠিকানা লিখুন।')
      return
    }

    setIsResending(true)
    try {
      const updated = await resendVerification(targetEmail)
      setCooldownSeconds(updated.retryAfterSeconds ?? 60)
      setStatusMessage('আপনার ইমেইলে একটি নতুন যাচাইকরণ লিংক পাঠানো হয়েছে।')
    } catch (error) {
      if (error instanceof AuthServiceError) {
        if (error.code === AUTH_STATUS.RATE_LIMITED && error.retryAfterSeconds) {
          setCooldownSeconds(error.retryAfterSeconds)
        }
        if (error.code === AUTH_STATUS.TOKEN_EXPIRED) {
          setIsExpiredPending(true)
        }
        setErrorMessage(error.message)
      } else {
        setErrorMessage('যাচাইকরণ ইমেইল পাঠানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
      }
    } finally {
      setIsResending(false)
    }
  }

  const handleChangeEmail = () => {
    clearPendingVerification()
    navigate('/register')
  }

  return (
    <AuthLayout
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-brand-forest underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>লগইন পৃষ্ঠায় ফিরে যান</span>
        </Link>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-cream text-brand-forest">
            <Mail className="h-7 w-7" aria-hidden="true" />
          </div>

          <h1 className="text-xl font-bold text-app-text sm:text-2xl">
            আপনার ইমেইল যাচাই করুন
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-app-muted">
            আমরা আপনার ইমেইলে একটি যাচাইকরণ লিংক পাঠিয়েছি। ইমেইলের ইনবক্স দেখুন এবং লিংকে ক্লিক করে নিবন্ধন সম্পন্ন করুন।
          </p>
        </div>

        {targetEmail ? (
          <div className="rounded-xl border border-app-border bg-app-bg px-4 py-3 text-center">
            <p className="text-xs text-app-muted">পাঠানো হয়েছে</p>
            <p className="mt-0.5 break-all text-sm font-semibold text-app-text">
              {showFullEmail ? targetEmail : maskEmailAddress(targetEmail)}
            </p>
            <button
              type="button"
              onClick={() => setShowFullEmail((prev) => !prev)}
              className="mt-1 cursor-pointer text-xs font-medium text-brand-forest hover:underline"
            >
              {showFullEmail ? 'ইমেইল আংশিক লুকান' : 'সম্পূর্ণ ইমেইল দেখুন'}
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <label htmlFor="resend-email" className="block text-sm font-medium text-app-text">
              ইমেইল ঠিকানা
            </label>
            <input
              id="resend-email"
              type="email"
              inputMode="email"
              value={emailInput}
              onChange={(event) => setEmailInput(event.target.value)}
              placeholder="example@gmail.com"
              className="min-h-[46px] w-full rounded-xl border border-app-border bg-app-surface px-3.5 py-2.5 text-base text-app-text focus:border-brand-forest focus:outline-none focus:ring-2 focus:ring-brand-forest/20"
            />
          </div>
        )}

        <div className="rounded-xl border border-app-border bg-app-bg/70 p-3.5 text-xs leading-relaxed text-app-muted">
          <p className="font-semibold text-app-text">ইমেইল খুঁজে পাচ্ছেন না?</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            <li>আপনার ইনবক্সের পাশাপাশি Spam বা Junk ফোল্ডার পরীক্ষা করুন।</li>
            <li>যাচাইকরণ সম্পন্ন না হওয়া পর্যন্ত আপনার অ্যাকাউন্ট সক্রিয় হবে না।</li>
          </ul>
        </div>

        <AuthAlert variant="success" message={statusMessage} />
        {pendingVerification?.emailDeliveryStatus === 'failed' && !errorMessage && (
          <AuthAlert
            variant="error"
            message="আগের যাচাইকরণ ইমেইলটি পাঠানো যায়নি। অনুগ্রহ করে নিচের বোতামে ক্লিক করে আবার পাঠানোর চেষ্টা করুন।"
          />
        )}
        <AuthAlert variant="error" message={errorMessage}>
          {isExpiredPending && (
            <Link
              to="/register"
              className="mt-1 inline-block font-semibold text-brand-forest underline underline-offset-2"
            >
              নতুন করে নিবন্ধন করুন
            </Link>
          )}
        </AuthAlert>

        {isDevMock && pendingVerification?.devPreviewPath && (
          <AuthAlert
            variant="info"
            title="ডেভেলপমেন্ট মক যাচাইকরণ লিংক"
            message="মক মোডে প্রকৃত ইমেইল পাঠানো হয় না। নিচের লিংকে ক্লিক করে ইমেইল যাচাইকরণ ফ্লো পরীক্ষা করতে পারেন:"
          >
            <Link
              to={pendingVerification.devPreviewPath}
              className="mt-1.5 inline-flex min-h-[36px] items-center rounded-lg bg-brand-forest px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-forest/90"
            >
              যাচাইকরণ লিংক খুলুন
            </Link>
          </AuthAlert>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleResend}
            disabled={isResending || cooldownSeconds > 0}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-forest px-4 py-3 text-base font-semibold text-white transition hover:bg-brand-forest/92 disabled:cursor-not-allowed disabled:opacity-65"
          >
            {isResending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>ইমেইল পাঠানো হচ্ছে...</span>
              </>
            ) : cooldownSeconds > 0 ? (
              <span>{cooldownSeconds} সেকেন্ড পর আবার পাঠান</span>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>আবার ইমেইল পাঠান</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleChangeEmail}
            disabled={isResending}
            className="flex min-h-[46px] w-full cursor-pointer items-center justify-center rounded-xl border border-app-border bg-app-surface px-4 py-2.5 text-sm font-semibold text-app-text transition hover:bg-app-bg disabled:cursor-not-allowed disabled:opacity-60"
          >
            ইমেইল ঠিকানা পরিবর্তন করুন
          </button>
        </div>
      </div>
    </AuthLayout>
  )
}
