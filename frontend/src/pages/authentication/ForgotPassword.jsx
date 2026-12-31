import { useState } from 'react'
import { ArrowLeft, Loader2, MailCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import AuthForm, { AuthAlert } from '../../components/authentication/AuthForm'
import AuthLayout from '../../components/authentication/AuthLayout'
import { useAuth } from '../../hooks/useAuth'
import {
  AuthServiceError,
  isValidEmailFormat,
} from '../../services/auth/authAdapter'

export default function ForgotPassword() {
  const { forgotPassword, authMode } = useAuth()

  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [devPreviewPath, setDevPreviewPath] = useState(null)

  const isDevMock = import.meta.env.DEV && authMode === 'mock'

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    setEmailError('')

    if (!email.trim()) {
      setEmailError('ইমেইল ঠিকানা লিখুন।')
      return
    }
    if (!isValidEmailFormat(email)) {
      setEmailError('সঠিক ইমেইল ঠিকানা লিখুন।')
      return
    }

    setIsSubmitting(true)
    try {
      const result = await forgotPassword(email)
      setDevPreviewPath(result?.devPreviewPath || null)
      setSubmitted(true)
    } catch (error) {
      if (error instanceof AuthServiceError) {
        setFormError(error.message)
      } else {
        setFormError('অনুরোধ পাঠানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title={submitted ? undefined : 'পাসওয়ার্ড ভুলে গেছেন?'}
      description={
        submitted
          ? undefined
          : 'আপনার অ্যাকাউন্টের ইমেইল ঠিকানা লিখুন। পাসওয়ার্ড পরিবর্তনের নির্দেশনা পাঠানো হবে।'
      }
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
      {submitted ? (
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-sage/15 text-brand-forest">
            <MailCheck className="h-7 w-7" aria-hidden="true" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold text-app-text sm:text-2xl">
              আপনার ইমেইল দেখুন
            </h1>
            <p className="text-sm leading-relaxed text-app-muted">
              যদি এই ইমেইলের জন্য একটি অ্যাকাউন্ট থাকে, তাহলে পাসওয়ার্ড পরিবর্তনের লিংক পাঠানো হয়েছে।
            </p>
          </div>

          {isDevMock && devPreviewPath && (
            <AuthAlert
              variant="info"
              title="ডেভেলপমেন্ট মক রিসেট লিংক"
              message="মক মোডে প্রকৃত ইমেইল পাঠানো হয় না। নিচের লিংকে ক্লিক করে পাসওয়ার্ড রিসেট ফ্লো পরীক্ষা করতে পারেন:"
            >
              <Link
                to={devPreviewPath}
                className="mt-1.5 inline-flex min-h-[36px] items-center rounded-lg bg-brand-forest px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-forest/90"
              >
                রিসেট লিংক খুলুন
              </Link>
            </AuthAlert>
          )}

          <button
            type="button"
            onClick={() => {
              setSubmitted(false)
              setDevPreviewPath(null)
            }}
            className="flex min-h-[46px] w-full cursor-pointer items-center justify-center rounded-xl border border-app-border bg-app-surface px-4 py-2.5 text-sm font-semibold text-app-text transition hover:bg-app-bg"
          >
            অন্য ইমেইল দিয়ে চেষ্টা করুন
          </button>
        </div>
      ) : (
        <AuthForm onSubmit={handleSubmit}>
          <AuthAlert variant="error" message={formError} />

          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-sm font-medium text-app-text">
              ইমেইল ঠিকানা <span className="text-app-error">*</span>
            </label>
            <input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                setEmailError('')
                setFormError('')
              }}
              placeholder="example@gmail.com"
              autoComplete="email"
              disabled={isSubmitting}
              required
              aria-invalid={Boolean(emailError)}
              className={`min-h-[46px] w-full rounded-xl border bg-app-surface px-3.5 py-2.5 text-base text-app-text placeholder:text-app-muted/70 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-app-bg ${
                emailError
                  ? 'border-app-error focus:border-app-error focus:ring-app-error/20'
                  : 'border-app-border focus:border-brand-forest focus:ring-brand-forest/20'
              }`}
            />
            {emailError && (
              <p className="text-xs font-medium text-app-error">{emailError}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-forest px-4 py-3 text-base font-semibold text-white transition hover:bg-brand-forest/92 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>লিঙ্ক পাঠানো হচ্ছে...</span>
              </>
            ) : (
              <span>রিসেট লিংক পাঠান</span>
            )}
          </button>
        </AuthForm>
      )}
    </AuthLayout>
  )
}
