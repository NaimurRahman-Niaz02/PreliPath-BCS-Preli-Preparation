import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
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
import { authService } from '../../services/auth/authService'

const BCS_BATCH_SUGGESTIONS = [
  '৪৭তম বিসিএস',
  '৪৮তম বিসিএস',
  '৪৯তম বিসিএস',
  '৫০তম বিসিএস',
]

export default function Register() {
  const navigate = useNavigate()
  const { register, googleLogin, passwordPolicy: contextPolicy } = useAuth()

  const [formValues, setFormValues] = useState({
    fullName: '',
    email: '',
    targetBcsBatch: '',
    password: '',
    confirmPassword: '',
  })
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [alreadyVerifiedEmail, setAlreadyVerifiedEmail] = useState('')
  const [deliveryFailedEmail, setDeliveryFailedEmail] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [backendPolicy, setBackendPolicy] = useState(contextPolicy)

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

  const handleChange = (field) => (event) => {
    const value = event.target.value
    setFormValues((prev) => ({ ...prev, [field]: value }))
    setFieldErrors((prev) => ({ ...prev, [field]: '' }))
    setFormError('')
    setAlreadyVerifiedEmail('')
    setDeliveryFailedEmail('')
    setDeliveryFailedEmail('')
  }

  const validateForm = () => {
    const errors = {}
    if (!formValues.fullName.trim()) {
      errors.fullName = 'পূর্ণ নাম লিখুন।'
    }
    if (!formValues.email.trim()) {
      errors.email = 'ইমেইল ঠিকানা লিখুন।'
    } else if (!isValidEmailFormat(formValues.email)) {
      errors.email = 'সঠিক ইমেইল ঠিকানা লিখুন।'
    }
    if (!formValues.targetBcsBatch.trim()) {
      errors.targetBcsBatch = 'আপনার লক্ষ্য বিসিএস ব্যাচ উল্লেখ করুন।'
    }
    if (!formValues.password) {
      errors.password = 'পাসওয়ার্ড লিখুন।'
    } else if (
      activePolicy?.min_length &&
      formValues.password.length < activePolicy.min_length
    ) {
      errors.password = `পাসওয়ার্ড কমপক্ষে ${activePolicy.min_length} অক্ষরের হতে হবে।`
    }
    if (!formValues.confirmPassword) {
      errors.confirmPassword = 'পাসওয়ার্ড নিশ্চিত করুন।'
    } else if (formValues.password !== formValues.confirmPassword) {
      errors.confirmPassword = 'পাসওয়ার্ড দুটি মিলছে না।'
    }

    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    setAlreadyVerifiedEmail('')
    setDeliveryFailedEmail('')

    if (!validateForm()) {
      return
    }

    setIsSubmitting(true)
    try {
      const result = await register({
        fullName: formValues.fullName,
        email: formValues.email,
        targetBcsBatch: formValues.targetBcsBatch,
        password: formValues.password,
      })

      if (result.status === AUTH_STATUS.VERIFICATION_REQUIRED) {
        navigate('/check-email', {
          state: { email: result.pending.email },
          replace: true,
        })
        return
      }

      navigate('/dashboard', { replace: true })
    } catch (error) {
      if (error instanceof AuthServiceError) {
        if (error.code === AUTH_STATUS.ALREADY_VERIFIED) {
          setAlreadyVerifiedEmail(error.email || formValues.email.trim().toLowerCase())
          setFormError(error.message)
          return
        }

        if (error.code === AUTH_STATUS.EMAIL_DELIVERY_FAILED) {
          setDeliveryFailedEmail(
            error.email || formValues.email.trim().toLowerCase()
          )
          setFormError(error.message)
          return
        }

        if (error.fieldErrors && Object.keys(error.fieldErrors).length > 0) {
          setFieldErrors((prev) => ({
            ...prev,
            fullName: error.fieldErrors.full_name || prev.fullName,
            email: error.fieldErrors.email || prev.email,
            targetBcsBatch:
              error.fieldErrors.target_bcs_batch || prev.targetBcsBatch,
            password: error.fieldErrors.password || prev.password,
          }))
        }
        setFormError(error.message)
      } else {
        setFormError('নিবন্ধন সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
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
        navigate('/dashboard', { replace: true })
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
    [googleLogin, navigate]
  )

  return (
    <AuthLayout
      title="আপনার প্রস্তুতির যাত্রা শুরু হোক"
      description="PreliPath-এ অ্যাকাউন্ট তৈরি করে আপনার বিসিএস প্রস্তুতি শুরু করুন।"
      footer={
        <p>
          ইতিমধ্যেই অ্যাকাউন্ট আছে?{' '}
          <Link
            to="/login"
            className="font-semibold text-brand-forest underline-offset-4 hover:underline"
          >
            লগইন করুন
          </Link>
        </p>
      }
    >
      <AuthForm onSubmit={handleSubmit}>
        <AuthAlert variant="error" message={formError}>
          {alreadyVerifiedEmail && (
            <Link
              to="/login"
              state={{ email: alreadyVerifiedEmail }}
              className="mt-1 inline-block font-semibold text-brand-forest underline underline-offset-2"
            >
              লগইন পৃষ্ঠায় যান
            </Link>
          )}
          {deliveryFailedEmail && (
            <Link
              to="/check-email"
              state={{ email: deliveryFailedEmail }}
              className="mt-1 inline-block font-semibold text-brand-forest underline underline-offset-2"
            >
              পুনরায় যাচাইকরণ ইমেইল পাঠান
            </Link>
          )}
        </AuthAlert>

        <div className="space-y-1.5">
          <label htmlFor="fullName" className="block text-sm font-medium text-app-text">
            পূর্ণ নাম <span className="text-app-error">*</span>
          </label>
          <input
            id="fullName"
            name="fullName"
            type="text"
            value={formValues.fullName}
            onChange={handleChange('fullName')}
            placeholder="যেমন: রহিম আহমেদ"
            autoComplete="name"
            disabled={isSubmitting}
            required
            aria-invalid={Boolean(fieldErrors.fullName)}
            className={`min-h-[46px] w-full rounded-xl border bg-app-surface px-3.5 py-2.5 text-base text-app-text placeholder:text-app-muted/70 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-app-bg ${
              fieldErrors.fullName
                ? 'border-app-error focus:border-app-error focus:ring-app-error/20'
                : 'border-app-border focus:border-brand-forest focus:ring-brand-forest/20'
            }`}
          />
          {fieldErrors.fullName && (
            <p className="text-xs font-medium text-app-error">{fieldErrors.fullName}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="email" className="block text-sm font-medium text-app-text">
            ইমেইল ঠিকানা <span className="text-app-error">*</span>
          </label>
          <input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            value={formValues.email}
            onChange={handleChange('email')}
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

        <div className="space-y-2">
          <label
            htmlFor="targetBcsBatch"
            className="block text-sm font-medium text-app-text"
          >
            লক্ষ্য বিসিএস ব্যাচ <span className="text-app-error">*</span>
          </label>
          <input
            id="targetBcsBatch"
            name="targetBcsBatch"
            type="text"
            value={formValues.targetBcsBatch}
            onChange={handleChange('targetBcsBatch')}
            placeholder="যেমন: ৫০তম বিসিএস"
            disabled={isSubmitting}
            required
            aria-invalid={Boolean(fieldErrors.targetBcsBatch)}
            className={`min-h-[46px] w-full rounded-xl border bg-app-surface px-3.5 py-2.5 text-base text-app-text placeholder:text-app-muted/70 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-app-bg ${
              fieldErrors.targetBcsBatch
                ? 'border-app-error focus:border-app-error focus:ring-app-error/20'
                : 'border-app-border focus:border-brand-forest focus:ring-brand-forest/20'
            }`}
          />

          <div className="flex flex-wrap gap-1.5">
            {BCS_BATCH_SUGGESTIONS.map((batch) => {
              const selected = formValues.targetBcsBatch === batch
              return (
                <button
                  key={batch}
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setFormValues((prev) => ({ ...prev, targetBcsBatch: batch }))
                    setFieldErrors((prev) => ({ ...prev, targetBcsBatch: '' }))
                  }}
                  className={`min-h-[32px] cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    selected
                      ? 'border-brand-forest bg-brand-forest text-white'
                      : 'border-app-border bg-app-bg text-app-muted hover:border-brand-sage hover:text-app-text'
                  }`}
                >
                  {batch}
                </button>
              )
            })}
          </div>

          {fieldErrors.targetBcsBatch && (
            <p className="text-xs font-medium text-app-error">
              {fieldErrors.targetBcsBatch}
            </p>
          )}
        </div>

        <PasswordField
          id="password"
          label="পাসওয়ার্ড"
          value={formValues.password}
          onChange={handleChange('password')}
          placeholder="নতুন পাসওয়ার্ড লিখুন"
          autoComplete="new-password"
          hint={passwordHint}
          error={fieldErrors.password}
          disabled={isSubmitting}
        />

        <PasswordField
          id="confirmPassword"
          label="পাসওয়ার্ড নিশ্চিত করুন"
          value={formValues.confirmPassword}
          onChange={handleChange('confirmPassword')}
          placeholder="পাসওয়ার্ডটি পুনরায় লিখুন"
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
              <span>আপনার তথ্য যাচাই করা হচ্ছে...</span>
            </>
          ) : (
            <span>অ্যাকাউন্ট তৈরি করুন</span>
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
