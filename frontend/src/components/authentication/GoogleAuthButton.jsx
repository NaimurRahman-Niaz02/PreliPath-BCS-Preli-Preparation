import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import {
  isGoogleAuthConfigured,
  renderGoogleSignInButton,
} from '../../services/auth/googleAuthService'

export default function GoogleAuthButton({
  onSuccessToken,
  onError,
  disabled = false,
}) {
  const containerRef = useRef(null)
  const onSuccessRef = useRef(onSuccessToken)
  const onErrorRef = useRef(onError)
  onSuccessRef.current = onSuccessToken
  onErrorRef.current = onError

  const configured = isGoogleAuthConfigured()
  const [isLoading, setIsLoading] = useState(configured)
  const [unavailableMessage, setUnavailableMessage] = useState('')

  useEffect(() => {
    if (!configured) {
      setIsLoading(false)
      return undefined
    }

    let active = true
    setIsLoading(true)
    renderGoogleSignInButton(
      containerRef.current,
      (idToken) => {
        if (active) {
          onSuccessRef.current?.(idToken)
        }
      },
      (err) => {
        if (active) {
          setUnavailableMessage(err.message)
          onErrorRef.current?.(err)
        }
      }
    ).finally(() => {
      if (active) {
        setIsLoading(false)
      }
    })

    return () => {
      active = false
    }
  }, [configured])

  const overlayActive = configured && !isLoading && !unavailableMessage

  return (
    <div className="space-y-1.5">
      <div
        className={`relative min-h-[46px] w-full overflow-hidden rounded-xl ${
          disabled ? 'pointer-events-none opacity-60' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (!configured) {
              setUnavailableMessage(
                'Google সাইন-ইন এখনো কনফিগার করা হয়নি। অনুগ্রহ করে ইমেইল ও পাসওয়ার্ড ব্যবহার করুন।'
              )
            }
          }}
          disabled={disabled || isLoading}
          className="flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-app-border bg-app-surface px-4 py-2.5 text-sm font-semibold text-app-text transition hover:bg-app-bg disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-app-muted" aria-hidden="true" />
          ) : (
            <GoogleMark />
          )}
          <span>Continue with Google</span>
        </button>

        {configured ? (
          <div
            ref={containerRef}
            aria-hidden="true"
            className={
              overlayActive
                ? 'absolute inset-0 z-10 flex items-center justify-center overflow-hidden opacity-[0.001]'
                : 'pointer-events-none absolute inset-0 overflow-hidden opacity-0'
            }
          />
        ) : null}
      </div>

      {unavailableMessage ? (
        <p
          className={`text-center text-xs ${
            configured ? 'text-app-error' : 'text-app-muted'
          }`}
          role={configured ? 'alert' : 'status'}
        >
          {unavailableMessage}
        </p>
      ) : null}
    </div>
  )
}

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  )
}
