import { useEffect, useRef, useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AuthAlert } from '../../components/authentication/AuthForm'
import AuthLayout from '../../components/authentication/AuthLayout'
import VerificationStatus from '../../components/authentication/VerificationStatus'
import { useAuth } from '../../hooks/useAuth'
import { AUTH_STATUS, AuthServiceError } from '../../services/auth/authAdapter'

export default function VerifyEmail() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { verifyEmail, resendVerification, pendingVerification } = useAuth()

  const [state, setState] = useState('verifying')
  const [errorMessage, setErrorMessage] = useState('')
  const [associatedEmail, setAssociatedEmail] = useState(
    pendingVerification?.email || ''
  )
  const [isResending, setIsResending] = useState(false)
  const [resendError, setResendError] = useState('')

  const processedTokenRef = useRef(false)

  useEffect(() => {
    if (processedTokenRef.current) {
      return
    }
    processedTokenRef.current = true

    const token = searchParams.get('token')
    if (typeof window !== 'undefined' && window.location.search) {
      // Remove verification token from browser URL immediately after reading.
      window.history.replaceState({}, '', '/verify-email')
    }

    if (!token || !token.trim()) {
      setState('invalid')
      return
    }

    let redirectTimer = null
    async function processVerification() {
      try {
        await verifyEmail(token.trim())
        setState('success')
        redirectTimer = window.setTimeout(() => {
          navigate('/dashboard', { replace: true })
        }, 1200)
      } catch (error) {
        if (error instanceof AuthServiceError) {
          if (error.email) {
            setAssociatedEmail(error.email)
          }
          if (error.code === AUTH_STATUS.TOKEN_EXPIRED) {
            setState('expired')
          } else if (error.code === AUTH_STATUS.TOKEN_USED) {
            setState('used')
          } else {
            setState('invalid')
          }
          setErrorMessage(error.message)
        } else {
          setState('invalid')
          setErrorMessage('ইমেইল যাচাই করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
        }
      }
    }

    processVerification()
    return () => {
      if (redirectTimer) {
        window.clearTimeout(redirectTimer)
      }
    }
  }, [navigate, searchParams, verifyEmail])

  const handleRequestNewLink = async () => {
    setResendError('')
    const emailToUse = associatedEmail || pendingVerification?.email
    if (!emailToUse) {
      navigate('/register', { replace: true })
      return
    }

    setIsResending(true)
    try {
      const updated = await resendVerification(emailToUse)
      navigate('/check-email', {
        state: { email: updated.email },
        replace: true,
      })
    } catch (error) {
      if (error instanceof AuthServiceError) {
        setResendError(error.message)
      } else {
        setResendError('নতুন যাচাইকরণ লিংক পাঠানো যায়নি। অনুগ্রহ করে আবার নিবন্ধন করুন।')
      }
    } finally {
      setIsResending(false)
    }
  }

  return (
    <AuthLayout>
      <VerificationStatus state={state} customError={errorMessage}>
        {state === 'success' && (
          <div className="space-y-3 pt-1">
            <p className="text-xs font-medium text-brand-sage">
              ড্যাশবোর্ডে নিয়ে যাওয়া হচ্ছে...
            </p>
            <Link
              to="/dashboard"
              className="inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-brand-forest px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/92"
            >
              ড্যাশবোর্ডে যান
            </Link>
          </div>
        )}

        {state === 'expired' && (
          <div className="space-y-3 pt-1">
            <AuthAlert variant="error" message={resendError} />

            {associatedEmail ? (
              <button
                type="button"
                onClick={handleRequestNewLink}
                disabled={isResending}
                className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-forest px-4 py-3 text-base font-semibold text-white transition hover:bg-brand-forest/92 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {isResending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>লিংক পাঠানো হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span>নতুন যাচাইকরণ লিংক পাঠান</span>
                  </>
                )}
              </button>
            ) : (
              <Link
                to="/register"
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-brand-forest px-4 py-3 text-base font-semibold text-white transition hover:bg-brand-forest/92"
              >
                পুনরায় নিবন্ধন করুন
              </Link>
            )}

            <div className="flex items-center justify-center gap-4 text-sm">
              <Link
                to="/register"
                className="font-medium text-brand-forest hover:underline"
              >
                আবার নিবন্ধন করুন
              </Link>
              <span className="text-app-border">|</span>
              <Link
                to="/login"
                className="font-medium text-app-muted hover:text-app-text hover:underline"
              >
                লগইন
              </Link>
            </div>
          </div>
        )}

        {(state === 'invalid' || state === 'used') && (
          <div className="space-y-2.5 pt-1">
            <Link
              to="/login"
              className="inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-brand-forest px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/92"
            >
              লগইন পৃষ্ঠায় যান
            </Link>
            <div className="flex items-center justify-center gap-4 pt-1 text-sm">
              <Link
                to="/register"
                className="font-medium text-brand-forest hover:underline"
              >
                নতুন অ্যাকাউন্ট তৈরি করুন
              </Link>
              <span className="text-app-border">|</span>
              <Link
                to="/check-email"
                className="font-medium text-app-muted hover:text-app-text hover:underline"
              >
                ইমেইল আবার পাঠান
              </Link>
            </div>
          </div>
        )}
      </VerificationStatus>
    </AuthLayout>
  )
}
