import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Clock, Loader2 } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import AuthForm, { AuthAlert } from '../../components/authentication/AuthForm'
import AuthLayout from '../../components/authentication/AuthLayout'
import PasswordField from '../../components/authentication/PasswordField'
import { useAuth } from '../../hooks/useAuth'
import { AUTH_STATUS, AuthServiceError } from '../../services/auth/authAdapter'
import { authService } from '../../services/auth/authService'

export default function ResetPassword() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { resetPassword, passwordPolicy: contextPolicy } = useAuth()

  const tokenRef = useRef('')
  const initializedRef = useRef(false)

  const [tokenState, setTokenState] = useState('ready') // ready | expired | invalid | used | success
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [backendPolicy, setBackendPolicy] = useState(contextPolicy)

  useEffect(() => {
    if (initializedRef.current) {
      return
    }
    initializedRef.current = true

    const token = searchParams.get('token')
    if (typeof window !== 'undefined' && window.location.search) {
      // Remove reset token from browser URL immediately after reading.
      window.history.replaceState({}, '', '/reset-password')
    }

    if (!token || !token.trim()) {
      setTokenState('invalid')
      setFormError('পাসওয়ার্ড পরিবর্তনের লিংকটি সঠিক নয় বা অসম্পূর্ণ।')
      return
    }

    tokenRef.current = token.trim()
  }, [searchParams])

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

  const activePolicy = contextPolicy || backendPolicy
  const passwordHint =
    activePolicy?.description ||
    (activePolicy?.min_length
      ? `পাসওয়ার্ড কমপক্ষে ${activePolicy.min_length} অক্ষরের হতে হবে।`
      : '')

  const validateForm = () => {
    const errors = {}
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
      await resetPassword({
        token: tokenRef.current,
        newPassword,
      })
      setTokenState('success')
      window.setTimeout(() => {
        navigate('/dashboard', { replace: true })
      }, 900)
    } catch (error) {
      if (error instanceof AuthServiceError) {
        if (error.code === AUTH_STATUS.TOKEN_EXPIRED) {
          setTokenState('expired')
        } else if (error.code === AUTH_STATUS.TOKEN_USED) {
          setTokenState('used')
        } else if (error.code === AUTH_STATUS.TOKEN_INVALID) {
          setTokenState('invalid')
        }
        if (error.fieldErrors && Object.keys(error.fieldErrors).length > 0) {
          setFieldErrors((prev) => ({
            ...prev,
            newPassword: error.fieldErrors.new_password || prev.newPassword,
          }))
        }
        setFormError(error.message)
      } else {
        setFormError('পাসওয়ার্ড পরিবর্তন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  if (tokenState === 'success') {
    return (
      <AuthLayout>
        <div className="space-y-4 text-center" role="status" aria-live="polite">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-sage/15 text-brand-forest">
            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-app-text sm:text-2xl">
            আপনার পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে!
          </h1>
          <p className="text-sm text-app-muted">
            আপনি স্বয়ংক্রিয়ভাবে লগইন হয়েছেন। ড্যাশবোর্ডে নিয়ে যাওয়া হচ্ছে...
          </p>
          <Link
            to="/dashboard"
            className="inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-brand-forest px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/92"
          >
            ড্যাশবোর্ডে যান
          </Link>
        </div>
      </AuthLayout>
    )
  }

  if (tokenState === 'expired' || tokenState === 'invalid' || tokenState === 'used') {
    const isExpired = tokenState === 'expired'
    return (
      <AuthLayout>
        <div className="space-y-5 text-center" role="alert">
          <div
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
              isExpired
                ? 'bg-brand-maroon/10 text-brand-maroon'
                : 'bg-app-error/10 text-app-error'
            }`}
          >
            {isExpired ? (
              <Clock className="h-7 w-7" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-7 w-7" aria-hidden="true" />
            )}
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold text-app-text sm:text-2xl">
              {isExpired
                ? 'পাসওয়ার্ড পরিবর্তনের লিংকের মেয়াদ শেষ হয়েছে।'
                : tokenState === 'used'
                  ? 'এই রিসেট লিংকটি ইতিমধ্যে ব্যবহৃত হয়েছে।'
                  : 'রিসেট লিংকটি সঠিক নয়।'}
            </h1>
            <p className="text-sm leading-relaxed text-app-muted">
              {formError ||
                'অনুগ্রহ করে নতুন একটি পাসওয়ার্ড রিসেট লিংক অনুরোধ করুন।'}
            </p>
          </div>

          <div className="space-y-2.5">
            <Link
              to="/forgot-password"
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-brand-forest px-4 py-3 text-base font-semibold text-white transition hover:bg-brand-forest/92"
            >
              নতুন রিসেট লিংক নিন
            </Link>
            <Link
              to="/login"
              className="inline-flex min-h-[44px] w-full items-center justify-center text-sm font-medium text-app-muted hover:text-app-text hover:underline"
            >
              লগইন পৃষ্ঠায় ফিরে যান
            </Link>
          </div>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="নতুন পাসওয়ার্ড তৈরি করুন"
      description="আপনার অ্যাকাউন্টের জন্য একটি নিরাপদ নতুন পাসওয়ার্ড সেট করুন।"
      footer={
        <Link
          to="/login"
          className="font-semibold text-brand-forest underline-offset-4 hover:underline"
        >
          লগইন পৃষ্ঠায় ফিরে যান
        </Link>
      }
    >
      <AuthForm onSubmit={handleSubmit}>
        <AuthAlert variant="error" message={formError} />

        <PasswordField
          id="newPassword"
          label="নতুন পাসওয়ার্ড"
          value={newPassword}
          onChange={(event) => {
            setNewPassword(event.target.value)
            setFieldErrors((prev) => ({ ...prev, newPassword: '' }))
            setFormError('')
          }}
          placeholder="নতুন পাসওয়ার্ড লিখুন"
          autoComplete="new-password"
          hint={passwordHint}
          error={fieldErrors.newPassword}
          disabled={isSubmitting}
        />

        <PasswordField
          id="confirmPassword"
          label="নতুন পাসওয়ার্ড নিশ্চিত করুন"
          value={confirmPassword}
          onChange={(event) => {
            setConfirmPassword(event.target.value)
            setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }))
            setFormError('')
          }}
          placeholder="নতুন পাসওয়ার্ডটি পুনরায় লিখুন"
          autoComplete="new-password"
          error={fieldErrors.confirmPassword}
          disabled={isSubmitting}
        />

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-forest px-4 py-3 text-base font-semibold text-white transition hover:bg-brand-forest/92 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>পাসওয়ার্ড পরিবর্তন হচ্ছে...</span>
            </>
          ) : (
            <span>পাসওয়ার্ড সংরক্ষণ করুন</span>
          )}
        </button>
      </AuthForm>
    </AuthLayout>
  )
}
