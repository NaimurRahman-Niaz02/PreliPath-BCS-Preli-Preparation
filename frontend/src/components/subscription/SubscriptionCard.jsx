import { useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Crown,
  Loader2,
  Sparkles,
  XCircle,
} from 'lucide-react'
import {
  formatBillingCycleLabel,
  formatMoney,
  formatSubscriptionDate,
} from '../../utils/subscriptionFormat.js'

export default function SubscriptionCard({
  subscriptionStatus,
  plans = [],
  selectedBilling = 'monthly',
  onChangeBilling,
  onStartUpgrade,
  onConfirmCancelSubscription,
  isLoading = false,
  isCreatingCheckout = false,
  isCancelling = false,
  errorMessage = '',
  actionSuccess = '',
  actionError = '',
}) {
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false)

  const isPro = Boolean(subscriptionStatus?.is_pro)
  const sub = subscriptionStatus?.subscription || null
  const isExpiredHistory = !isPro && sub?.status === 'expired'
  const isCancelledScheduled = isPro && Boolean(sub?.cancel_at_period_end)
  const simulatedEnabled = subscriptionStatus?.simulated_checkout_enabled ?? true

  const proPlan = plans.find((plan) => plan.code === 'PRO')
  const proOptions = proPlan?.billing_options || []
  const activeOption =
    proOptions.find((opt) => opt.billing_cycle === selectedBilling) ||
    proOptions[0] ||
    null

  const handleConfirmCancel = async () => {
    await onConfirmCancelSubscription?.()
    setConfirmCancelOpen(false)
  }

  return (
    <div className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              isPro
                ? 'bg-brand-maroon/10 text-brand-maroon'
                : 'bg-brand-sage/15 text-brand-forest'
            }`}
          >
            {isPro ? (
              <Crown className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h2 className="text-base font-bold text-app-text">
              সাবস্ক্রিপশন ও প্ল্যান ব্যবস্থাপনা
            </h2>
            <p className="mt-0.5 text-xs text-app-muted">
              আপনার বর্তমান কার্যকর প্ল্যান, মেয়াদ এবং নবায়ন বা বাতিল সংক্রান্ত তথ্য।
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            isPro
              ? isCancelledScheduled
                ? 'bg-brand-cream text-brand-maroon'
                : 'bg-brand-maroon text-white'
              : 'bg-brand-sage/15 text-brand-forest'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {isPro
              ? isCancelledScheduled
                ? 'প্রো (মেয়াদ শেষে বাতিল)'
                : 'প্রো (সক্রিয়)'
              : 'ফ্রি (সক্রিয়)'}
          </span>
        </span>
      </div>

      {isLoading ? (
        <div className="mt-5 flex items-center gap-2 text-xs text-app-muted">
          <Loader2 className="h-4 w-4 animate-spin text-brand-forest" aria-hidden="true" />
          <span>সাবস্ক্রিপশনের তথ্য লোড হচ্ছে...</span>
        </div>
      ) : errorMessage ? (
        <div className="mt-4 rounded-xl border border-app-error/30 bg-red-50 p-3.5 text-xs text-app-error">
          {errorMessage}
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {actionSuccess && (
            <div className="rounded-xl border border-brand-sage/40 bg-brand-sage/10 p-3 text-xs font-medium text-brand-forest">
              {actionSuccess}
            </div>
          )}
          {actionError && (
            <div className="rounded-xl border border-app-error/30 bg-red-50 p-3 text-xs font-medium text-app-error">
              {actionError}
            </div>
          )}

          {isPro && sub ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
                  <p className="text-xs text-app-muted">বর্তমান প্ল্যান</p>
                  <p className="mt-1 text-sm font-bold text-brand-maroon">
                    Pro (প্রো)
                  </p>
                </div>
                <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
                  <p className="text-xs text-app-muted">বিলিং সাইকেল</p>
                  <p className="mt-1 text-sm font-semibold text-app-text">
                    {formatBillingCycleLabel(sub.billing_cycle)}
                  </p>
                </div>
                <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
                  <p className="text-xs text-app-muted">শুরুর তারিখ</p>
                  <p className="mt-1 text-sm font-semibold text-app-text">
                    {formatSubscriptionDate(sub.starts_at)}
                  </p>
                </div>
                <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
                  <p className="text-xs text-app-muted">মেয়াদ শেষ</p>
                  <p className="mt-1 text-sm font-semibold text-app-text">
                    {formatSubscriptionDate(sub.ends_at)}
                  </p>
                </div>
              </div>

              {isCancelledScheduled ? (
                <div className="rounded-xl border border-brand-maroon/25 bg-brand-cream/45 p-4 text-xs leading-relaxed text-app-text">
                  <p className="font-bold text-brand-maroon">
                    সাবস্ক্রিপশন বাতিল নির্ধারিত হয়েছে
                  </p>
                  <p className="mt-1">
                    আপনার প্রো অ্যাক্সেস{' '}
                    <strong>{formatSubscriptionDate(sub.ends_at)}</strong> পর্যন্ত সক্রিয় থাকবে। মেয়াদ শেষে স্বয়ংক্রিয়ভাবে ফ্রি প্ল্যানে ফিরে যাবে এবং কোনো স্বয়ংক্রিয় নবায়ন ঘটবে না।
                  </p>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-app-border bg-app-bg/60 px-4 py-3 text-xs text-app-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarClock className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                    <span>
                      সাবস্ক্রিপশন সক্রিয় ({sub.remaining_days ?? 0} দিন বাকি)। মেয়াদ শেষে স্বয়ংক্রিয় চার্জ হবে না।
                    </span>
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-app-border pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-app-border bg-app-bg p-1">
                    <button
                      type="button"
                      onClick={() => onChangeBilling?.('monthly')}
                      className={`min-h-[34px] cursor-pointer rounded-lg px-3 py-1 text-xs font-semibold ${
                        selectedBilling === 'monthly'
                          ? 'bg-brand-forest text-white'
                          : 'text-app-muted'
                      }`}
                    >
                      মাসিক {proOptions[0] ? `(${formatMoney(proOptions[0].price, proOptions[0].currency)})` : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeBilling?.('yearly')}
                      className={`min-h-[34px] cursor-pointer rounded-lg px-3 py-1 text-xs font-semibold ${
                        selectedBilling === 'yearly'
                          ? 'bg-brand-forest text-white'
                          : 'text-app-muted'
                      }`}
                    >
                      বার্ষিক {proOptions[1] ? `(${formatMoney(proOptions[1].price, proOptions[1].currency)})` : ''}
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!simulatedEnabled || !activeOption || isCreatingCheckout}
                    onClick={() =>
                      onStartUpgrade?.(activeOption?.billing_cycle || selectedBilling)
                    }
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-forest/90 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isCreatingCheckout && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>প্রো মেয়াদ নবায়ন / বৃদ্ধি করুন</span>
                  </button>
                </div>

                {!isCancelledScheduled && (
                  <button
                    type="button"
                    onClick={() => setConfirmCancelOpen(true)}
                    disabled={isCancelling}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-brand-maroon/30 px-3.5 py-2 text-xs font-semibold text-brand-maroon transition hover:bg-brand-maroon/5 disabled:opacity-60"
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    <span>সাবস্ক্রিপশন বাতিল করুন</span>
                  </button>
                )}
              </div>

              {confirmCancelOpen && (
                <div
                  role="dialog"
                  aria-label="সাবস্ক্রিপশন বাতিলের নিশ্চয়তা"
                  className="rounded-xl border border-brand-maroon/35 bg-brand-cream/40 p-4"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand-maroon"
                      aria-hidden="true"
                    />
                    <div className="space-y-2 text-xs text-app-text">
                      <p className="font-bold text-brand-maroon">
                        আপনি কি মেয়াদ শেষে প্রো বাতিল করতে চান?
                      </p>
                      <p>
                        বাতিল করলে আপনার বর্তমান প্রো সুবিধা{' '}
                        <strong>{formatSubscriptionDate(sub.ends_at)}</strong> পর্যন্ত অব্যাহত থাকবে এবং মেয়াদ শেষে অ্যাকাউন্টটি ফ্রি প্ল্যানে ফিরে আসবে।
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleConfirmCancel}
                          disabled={isCancelling}
                          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-brand-maroon px-3.5 py-1.5 text-xs font-semibold text-white"
                        >
                          {isCancelling && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          )}
                          <span>হ্যাঁ, মেয়াদ শেষে বাতিল করুন</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelOpen(false)}
                          disabled={isCancelling}
                          className="min-h-[36px] cursor-pointer rounded-lg border border-app-border bg-app-surface px-3.5 py-1.5 text-xs font-semibold text-app-text"
                        >
                          ফিরে যান
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {isExpiredHistory && sub && (
                <div className="rounded-xl border border-brand-maroon/25 bg-brand-maroon/5 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-brand-maroon">
                      পূর্ববর্তী প্ল্যান: Pro (মেয়াদোত্তীর্ণ / Expired)
                    </span>
                    <span className="rounded-full bg-brand-maroon/10 px-2.5 py-0.5 text-[11px] font-semibold text-brand-maroon">
                      মেয়াদ শেষ
                    </span>
                  </div>
                  <p className="mt-1.5 text-app-muted">
                    আগের মেয়াদ: {formatSubscriptionDate(sub.starts_at)} —{' '}
                    {formatSubscriptionDate(sub.ends_at)} ({formatBillingCycleLabel(sub.billing_cycle)})।
                    মেয়াদ শেষ হওয়ায় আপনার বর্তমান কার্যকর প্ল্যান এখন <strong>Free (ফ্রি)</strong>।
                  </p>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
                  <p className="text-xs text-app-muted">বর্তমান প্ল্যান</p>
                  <p className="mt-1 text-sm font-bold text-brand-forest">
                    Free (ফ্রি) — সক্রিয়
                  </p>
                </div>
                <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
                  <p className="text-xs text-app-muted">প্ল্যানের তথ্য</p>
                  <p className="mt-1 text-xs leading-relaxed text-app-muted">
                    কোনো মেয়াদসীমা নেই। প্রো সাবস্ক্রিপশন নিতে নিচের বিলিং সাইকেল নির্বাচন করুন।
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-app-border bg-app-bg/70 p-4">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-app-text">
                    PreliPath Pro-তে আপগ্রেড করুন
                  </p>
                  <p className="text-xs text-app-muted">
                    মাসিক অথবা বার্ষিক সিমুলেটেড চেকআউট বেছে নিন (ভবিষ্যতের প্রো ফিচারসহ)।
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-app-border bg-app-surface p-1">
                    <button
                      type="button"
                      onClick={() => onChangeBilling?.('monthly')}
                      className={`min-h-[36px] cursor-pointer rounded-lg px-3 py-1 text-xs font-semibold ${
                        selectedBilling === 'monthly'
                          ? 'bg-brand-forest text-white'
                          : 'text-app-muted'
                      }`}
                    >
                      মাসিক {proOptions[0] ? `(${formatMoney(proOptions[0].price, proOptions[0].currency)})` : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeBilling?.('yearly')}
                      className={`min-h-[36px] cursor-pointer rounded-lg px-3 py-1 text-xs font-semibold ${
                        selectedBilling === 'yearly'
                          ? 'bg-brand-forest text-white'
                          : 'text-app-muted'
                      }`}
                    >
                      বার্ষিক {proOptions[1] ? `(${formatMoney(proOptions[1].price, proOptions[1].currency)})` : ''}
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!simulatedEnabled || !activeOption || isCreatingCheckout}
                    onClick={() =>
                      onStartUpgrade?.(activeOption?.billing_cycle || selectedBilling)
                    }
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-maroon/90 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isCreatingCheckout && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>প্রো-তে আপগ্রেড করুন</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
