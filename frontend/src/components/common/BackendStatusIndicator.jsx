import { AlertCircle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react'

const STATUS_CONFIG = {
  checking: {
    label: 'সংযোগ পরীক্ষা করা হচ্ছে...',
    badgeBg: 'bg-brand-cream/70',
    badgeText: 'text-brand-maroon',
    borderColor: 'border-brand-cream',
    Icon: Loader2,
    spin: true,
  },
  connected: {
    label: 'ব্যাকএন্ড সংযুক্ত',
    badgeBg: 'bg-brand-sage/15',
    badgeText: 'text-brand-forest',
    borderColor: 'border-brand-sage/40',
    Icon: CheckCircle2,
    spin: false,
  },
  disconnected: {
    label: 'ব্যাকএন্ডের সাথে সংযোগ করা যাচ্ছে না।',
    badgeBg: 'bg-brand-maroon/10',
    badgeText: 'text-brand-maroon',
    borderColor: 'border-brand-maroon/30',
    Icon: AlertCircle,
    spin: false,
  },
}

export default function BackendStatusIndicator({
  status,
  healthData,
  errorMessage,
  onRetry,
}) {
  const config = STATUS_CONFIG[status] ?? STATUS_CONFIG.checking
  const StatusIcon = config.Icon
  const isChecking = status === 'checking'

  return (
    <div
      className={`rounded-xl border ${config.borderColor} bg-app-surface p-5 transition-colors`}
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${config.badgeBg} ${config.badgeText}`}
          >
            <StatusIcon
              className={`h-5 w-5 ${config.spin ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium tracking-wide text-app-muted">
              ব্যাকএন্ড সংযোগ অবস্থা
            </p>
            <p className={`text-base font-semibold ${config.badgeText}`}>
              {config.label}
            </p>

            {status === 'connected' && healthData && (
              <p className="text-xs text-app-muted">
                সার্ভিস: <span className="font-medium text-app-text">{healthData.service}</span>
                {healthData.message ? ` — ${healthData.message}` : ''}
              </p>
            )}

            {status === 'disconnected' && errorMessage && (
              <p className="text-xs text-brand-maroon/80">{errorMessage}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onRetry}
          disabled={isChecking}
          className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand-forest px-4 py-2.5 text-sm font-medium text-white transition hover:bg-brand-forest/90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            className={`h-4 w-4 ${isChecking ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>পুনরায় সংযোগ পরীক্ষা করুন</span>
        </button>
      </div>
    </div>
  )
}
