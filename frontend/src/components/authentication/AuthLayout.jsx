import { FlaskConical } from 'lucide-react'
import { Link } from 'react-router-dom'
import logo from '../../assets/prelipath-logo.png'
import { useAuth } from '../../hooks/useAuth'

export default function AuthLayout({
  title,
  description,
  children,
  footer = null,
}) {
  const { authMode } = useAuth()
  const isDevMock = import.meta.env.DEV && authMode === 'mock'

  return (
    <main className="flex min-h-dvh w-full flex-col items-center justify-center bg-app-bg px-4 py-6 text-app-text sm:px-6 sm:py-10">
      <div className="w-full max-w-[440px]">
        <div className="mb-5 flex flex-col items-center text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-forest"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-cream p-1.5 shadow-xs">
              <img
                src={logo}
                alt="PreliPath লোগো"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="text-left">
              <span className="block text-xl font-bold leading-tight tracking-tight text-brand-forest">
                PreliPath
              </span>
              <span className="block text-xs font-medium text-app-muted">
                বিসিএস প্রস্তুতির সঠিক পথ
              </span>
            </div>
          </Link>
        </div>

        {isDevMock && (
          <div
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-brand-cream bg-brand-cream/55 px-3.5 py-2.5 text-xs text-brand-maroon"
            role="note"
          >
            <FlaskConical
              className="mt-0.5 h-4 w-4 shrink-0 text-brand-maroon"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              <span className="font-semibold">ডেভেলপমেন্ট মক মোড:</span>{' '}
              ব্যাকএন্ড Auth API না থাকায় স্থানীয়ভাবে সিমুলেট করা হচ্ছে (প্রকৃত ইমেইল পাঠানো হচ্ছে না)।
            </p>
          </div>
        )}

        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-7">
          {(title || description) && (
            <header className="mb-5 space-y-1.5 text-center sm:text-left">
              {title && (
                <h1 className="text-xl font-bold leading-snug text-app-text sm:text-2xl">
                  {title}
                </h1>
              )}
              {description && (
                <p className="text-sm leading-relaxed text-app-muted">
                  {description}
                </p>
              )}
            </header>
          )}

          {children}
        </section>

        {footer && (
          <div className="mt-5 text-center text-sm text-app-muted">{footer}</div>
        )}
      </div>
    </main>
  )
}
