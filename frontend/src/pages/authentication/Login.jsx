import { useCallback, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthForm, { AuthAlert } from '../../components/authentication/AuthForm'
import AuthLayout from '../../components/authentication/AuthLayout'
import GoogleAuthButton from '../../components/authentication/GoogleAuthButton'
import PasswordField from '../../components/authentication/PasswordField'
import { useAuth } from '../../hooks/useAuth'
import {
  AUTH_STATUS,
  AuthServiceError,
  isValidEmailFormat,
} from '../../services/auth/authAdapter'

export default function Login() {
  const location = useLocation()
  const navigate = useNavigate()
  const { login, googleLogin } = useAuth()

  const [email, setEmail] = useState(location.state?.email || '')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const fromLocation = location.state?.from
  const destinationPath = fromLocation?.pathname
    ? `${fromLocation.pathname}${fromLocation.search || ''}`
    : '/dashboard'

  const validateForm = () => {
    const errors = {}
    if (!email.trim()) {
      errors.email = 'ইমেইল ঠিকানা লিখুন।'
    } else if (!isValidEmailFormat(email)) {
      errors.email = 'সঠিক ইমেইল ঠিকানা লিখুন।'
    }
    if (!password) {
      errors.password = 'পাসওয়ার্ড লিখুন।'
    }
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError('')

    if (!validateForm()) {
      return
    }

    setIsSubmitting(true)
    try {
      const result = await login({ email, password })

      if (result.status === AUTH_STATUS.VERIFICATION_REQUIRED) {
        navigate('/check-email', {
          state: { email: result.pending.email },
          replace: true,
        })
        return
      }

      navigate(destinationPath, { replace: true })
    } catch (error) {
      if (error instanceof AuthServiceError) {
        if (error.fieldErrors && Object.keys(error.fieldErrors).length > 0) {
          setFieldErrors((prev) => ({
            ...prev,
            email: error.fieldErrors.email || prev.email,
            password: error.fieldErrors.password || prev.password,
          }))
        }
        setFormError(error.message)
      } else {
        setFormError('লগইন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGoogleToken = useCallback(
    async (idToken) => {
      setFormError('')
      setIsSubmitting(true)
      try {
        const result = await googleLogin(idToken)
        if (result.status === AUTH_STATUS.VERIFICATION_REQUIRED) {
          navigate('/check-email', {
            state: { email: result.pending.email },
            replace: true,
          })
          return
        }
        navigate(destinationPath, { replace: true })
      } catch (error) {
        setFormError(
          error instanceof Error
            ? error.message
            : 'Google সাইন-ইন সম্পন্ন করা যায়নি।'
        )
      } finally {
        setIsSubmitting(false)
      }
    },
    [destinationPath, googleLogin, navigate]
  )

  return (
    <AuthLayout
      title="আবার ফিরে আসায় স্বাগতম"
      description="আপনার PreliPath অ্যাকাউন্টে লগইন করে বিসিএস প্রস্তুতি চালিয়ে যান।"
      footer={
        <p>
          নতুন অ্যাকাউন্ট খুলতে চান?{' '}
          <Link
            to="/register"
            className="font-semibold text-brand-forest underline-offset-4 hover:underline"
          >
            নিবন্ধন করুন
          </Link>
        </p>
      }
    >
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
              setFieldErrors((prev) => ({ ...prev, email: '' }))
              setFormError('')
            }}
            placeholder="example@gmail.com"
            autoComplete="email"
            disabled={isSubmitting}
            required
            aria-invalid={Boolean(fieldErrors.email)}
            className={`min-h-[46px] w-full rounded-xl border bg-app-surface px-3.5 py-2.5 text-base text-app-text placeholder:text-app-muted/70 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-app-bg ${
              fieldErrors.email
                ? 'border-app-error focus:border-app-error focus:ring-app-error/20'
                : 'border-app-border focus:border-brand-forest focus:ring-brand-forest/20'
            }`}
          />
          {fieldErrors.email && (
            <p className="text-xs font-medium text-app-error">{fieldErrors.email}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <PasswordField
            id="password"
            label="পাসওয়ার্ড"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value)
              setFieldErrors((prev) => ({ ...prev, password: '' }))
              setFormError('')
            }}
            autoComplete="current-password"
            error={fieldErrors.password}
            disabled={isSubmitting}
          />

          <div className="flex justify-end">
            <Link
              to="/forgot-password"
              className="text-xs font-semibold text-brand-forest hover:underline"
            >
              পাসওয়ার্ড ভুলে গেছেন?
            </Link>
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-forest px-4 py-3 text-base font-semibold text-white transition hover:bg-brand-forest/92 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>লগইন হচ্ছে...</span>
            </>
          ) : (
            <span>লগইন করুন</span>
          )}
        </button>

        <div className="relative py-1">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-app-border" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-app-surface px-3 text-app-muted">অথবা</span>
          </div>
        </div>

        <GoogleAuthButton
          onSuccessToken={handleGoogleToken}
          onError={(err) => setFormError(err.message)}
          disabled={isSubmitting}
        />
      </AuthForm>
    </AuthLayout>
  )
}
