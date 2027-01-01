import {
  CheckCircle2,
  Crown,
  Info,
  Loader2,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  formatBillingCycleLabel,
  formatMoney,
  formatSubscriptionDate,
} from '../../utils/subscriptionFormat.js'

export default function CheckoutSummary({
  checkout,
  onConfirm,
  onCancel,
  isConfirming = false,
  isCancelling = false,
  confirmationMessage = '',
  errorMessage = '',
}) {
  if (!checkout) {
    return null
  }

  const isPending = checkout.status === 'pending'
  const isCompleted = checkout.status === 'successful'
  const isCancelled = checkout.status === 'cancelled'
  const isExpired = checkout.status === 'expired'

  return (
    <div className="rounded-2xl border border-app-border bg-app-surface p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-app-border pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-maroon/10 text-brand-maroon">
            <Crown className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-app-text">
              সিমুলেটেড চেকআউট সারসংক্ষেপ
            </h1>
            <p className="mt-0.5 text-xs text-app-muted">
              রেফারেন্স: <span className="font-mono">{checkout.transaction_reference}</span>
            </p>
          </div>
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            isCompleted
              ? 'bg-brand-sage/15 text-brand-forest'
              : isPending
                ? 'bg-brand-cream text-brand-maroon'
                : 'bg-brand-maroon/10 text-brand-maroon'
          }`}
        >
          {isCompleted
            ? 'সক্রিয় সম্পন্ন'
            : isPending
              ? 'নিশ্চিতকরণের অপেক্ষায়'
              : isCancelled
                ? 'বাতিল হয়েছে'
                : 'মেয়াদোত্তীর্ণ'}
        </span>
      </div>

      <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-brand-sage/35 bg-brand-cream/45 p-3.5 text-xs text-brand-forest">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="font-medium">
          {checkout.notice_bn ||
            'ডেমো চেকআউট — কোনো বাস্তব অর্থপ্রদান প্রক্রিয়া করা হবে না।'}
        </p>
      </div>

      {errorMessage && (
        <div className="mt-4 rounded-xl border border-app-error/30 bg-red-50 p-3.5 text-xs font-medium text-app-error">
          {errorMessage}
        </div>
      )}

      {isCompleted && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-brand-sage/40 bg-brand-sage/10 p-4 text-xs text-brand-forest">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-bold">
              {confirmationMessage ||
                'সিমুলেটেড পেমেন্ট সফল হয়েছে! আপনার প্রো সাবস্ক্রিপশন সক্রিয় হয়েছে।'}
            </p>
            <p className="mt-1">
              এখন আপনার অ্যাকাউন্ট পেজ থেকে প্রো স্ট্যাটাস ও লেনদেনের ইতিহাস দেখতে পারবেন।
            </p>
          </div>
        </div>
      )}

      {(isCancelled || isExpired) && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-brand-maroon/25 bg-brand-maroon/5 p-4 text-xs text-brand-maroon">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="font-medium">
            {isCancelled
              ? 'এই সিমুলেটেড চেকআউটটি বাতিল করা হয়েছে। কোনো সাবস্ক্রিপশন পরিবর্তন হয়নি।'
              : 'এই সিমুলেটেড চেকআউটের মেয়াদ শেষ হয়েছে। প্রয়োজনে নতুন চেকআউট শুরু করুন।'}
          </p>
        </div>
      )}

      <dl className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
          <dt className="text-xs text-app-muted">প্ল্যান</dt>
          <dd className="mt-1 text-sm font-bold text-app-text">
            {checkout.plan_code} (প্রো){' '}
            {checkout.is_renewal ? '— মেয়াদ নবায়ন' : ''}
          </dd>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
          <dt className="text-xs text-app-muted">বিলিং সাইকেল ও মেয়াদ</dt>
          <dd className="mt-1 text-sm font-semibold text-app-text">
            {formatBillingCycleLabel(checkout.billing_cycle)}
          </dd>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
          <dt className="text-xs text-app-muted">প্রদর্শিত মূল্য (ডেমো)</dt>
          <dd className="mt-1 text-base font-bold text-brand-maroon">
            {formatMoney(checkout.amount, checkout.currency)} ({checkout.currency})
          </dd>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
          <dt className="text-xs text-app-muted">সাবস্ক্রিপশন সময়কাল</dt>
          <dd className="mt-1 text-xs font-medium text-app-text">
            শুরু: {formatSubscriptionDate(checkout.estimated_starts_at)}
            <br />
            শেষ: {formatSubscriptionDate(checkout.estimated_ends_at)}
          </dd>
        </div>
      </dl>

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-app-border pt-5">
        {isPending ? (
          <>
            <button
              type="button"
              onClick={onConfirm}
              disabled={isConfirming || isCancelling}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isConfirming && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>সিমুলেটেড পেমেন্ট নিশ্চিত করুন</span>
            </button>

            <button
              type="button"
              onClick={onCancel}
              disabled={isConfirming || isCancelling}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-maroon/30 px-4 py-2.5 text-sm font-semibold text-brand-maroon transition hover:bg-brand-maroon/5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCancelling && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>চেকআউট বাতিল করুন</span>
            </button>
          </>
        ) : (
          <Link
            to="/account"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/90"
          >
            অ্যাকাউন্ট পেজে যান
          </Link>
        )}

        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-app-border bg-app-surface px-4 py-2.5 text-sm font-semibold text-app-text transition hover:bg-app-bg"
        >
          হোমে ফিরে যান
        </Link>
      </div>
    </div>
  )
}
