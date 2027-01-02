import { Children } from 'react'
import { AlertCircle, CheckCircle2, Info } from 'lucide-react'

const ALERT_STYLES = {
  error: {
    container: 'border-app-error/30 bg-app-error/5 text-app-error',
    Icon: AlertCircle,
  },
  success: {
    container: 'border-brand-sage/40 bg-brand-sage/10 text-brand-forest',
    Icon: CheckCircle2,
  },
  info: {
    container: 'border-brand-forest/20 bg-brand-cream/45 text-brand-forest',
    Icon: Info,
  },
}

export function AuthAlert({ variant = 'error', title = null, message, children = null }) {
  const hasChildren = Children.toArray(children).length > 0
  if (!title && !message && !hasChildren) {
    return null
  }
  const style = ALERT_STYLES[variant] || ALERT_STYLES.error
  const Icon = style.Icon

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      aria-live="polite"
      className={`rounded-xl border px-3.5 py-3 text-sm ${style.container}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          {title && <p className="font-semibold">{title}</p>}
          {message && <p className="leading-relaxed">{message}</p>}
          {children}
        </div>
      </div>
    </div>
  )
}

export default function AuthForm({ onSubmit, children, className = '' }) {
  return (
    <form onSubmit={onSubmit} noValidate className={`space-y-4 ${className}`}>
      {children}
    </form>
  )
}
