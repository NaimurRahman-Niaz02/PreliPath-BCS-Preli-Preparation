import { CheckCircle2, Crown, Loader2 } from 'lucide-react'
import {
  DEFAULT_FREE_FEATURES_BN,
  DEFAULT_PRO_FEATURES_BN,
  formatMoney,
  formatSubscriptionDate,
} from '../../utils/subscriptionFormat.js'

export default function PlansSection({
  plans = [],
  selectedBilling = 'monthly',
  onChangeBilling,
  onSelectPro,
  isAuthenticated = false,
  isPro = false,
  subscriptionEndsAt = null,
  isLoading = false,
  isCreatingCheckout = false,
  errorMessage = '',
  simulatedCheckoutEnabled = true,
  onRetry,
}) {
  const freePlan = plans.find((plan) => plan.code === 'FREE')
  const proPlan = plans.find((plan) => plan.code === 'PRO')
  const proOptions = proPlan?.billing_options || []
  const activeOption =
    proOptions.find((opt) => opt.billing_cycle === selectedBilling) ||
    proOptions[0] ||
    null

  const freeFeatures =
    freePlan?.notes_bn?.length > 0 ? freePlan.notes_bn : DEFAULT_FREE_FEATURES_BN
  const proFeatures =
    proPlan?.notes_bn?.length > 0 ? proPlan.notes_bn : DEFAULT_PRO_FEATURES_BN

  return (
    <section id="plans" className="scroll-mt-6 space-y-6">
      <div className="flex justify-center">
        <div
          role="group"
          aria-label="প্রো বিলিং সময়কাল"
          className="inline-flex rounded-xl border border-app-border bg-app-surface p-1 shadow-xs"
        >
          <button
            type="button"
            onClick={() => onChangeBilling?.('monthly')}
            className={`min-h-[40px] cursor-pointer rounded-lg px-5 py-1.5 text-xs font-semibold transition sm:text-sm ${
              selectedBilling === 'monthly'
                ? 'bg-brand-forest text-white'
                : 'text-app-muted hover:text-app-text'
            }`}
          >
            মাসিক
          </button>
          <button
            type="button"
            onClick={() => onChangeBilling?.('yearly')}
            className={`min-h-[40px] cursor-pointer rounded-lg px-5 py-1.5 text-xs font-semibold transition sm:text-sm ${
              selectedBilling === 'yearly'
                ? 'bg-brand-forest text-white'
                : 'text-app-muted hover:text-app-text'
            }`}
          >
            বার্ষিক
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2.5 rounded-2xl border border-app-border bg-app-surface p-6 text-sm text-app-muted">
          <Loader2 className="h-5 w-5 animate-spin text-brand-forest" aria-hidden="true" />
          <span>প্ল্যানের তথ্য লোড হচ্ছে...</span>
        </div>
      ) : errorMessage ? (
        <div className="rounded-2xl border border-app-error/30 bg-red-50 p-5 text-sm text-app-error">
          <p>{errorMessage}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 min-h-[38px] cursor-pointer rounded-xl bg-brand-maroon px-4 py-1.5 text-xs font-semibold text-white"
            >
              আবার চেষ্টা করুন
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          <article className="flex flex-col justify-between rounded-2xl border border-app-border bg-app-surface p-6 shadow-xs">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xl font-bold text-app-text">
                  {freePlan?.name || 'Free'} ({freePlan?.name_bn || 'ফ্রি'})
                </h3>
                <span className="rounded-full bg-brand-sage/15 px-3 py-1 text-xs font-semibold text-brand-forest">
                  {freePlan?.badge_bn || 'ডিফল্ট প্ল্যান'}
                </span>
              </div>

              <div className="mt-4 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-brand-forest">
                  {formatMoney(0, 'BDT')}
                </span>
                <span className="text-xs text-app-muted">চিরস্থায়ী / মেয়াদহীন</span>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-app-muted">
                {freePlan?.description_bn ||
                  'নতুন অ্যাকাউন্ট খুললেই স্বয়ংক্রিয়ভাবে সক্রিয় হয়—কোনো সাবস্ক্রিপশন ফি বা মেয়াদ নেই।'}
              </p>

              <ul className="mt-5 space-y-2.5 text-sm text-app-text">
                {freeFeatures.map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand-sage"
                      aria-hidden="true"
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 border-t border-app-border pt-4">
              {isAuthenticated ? (
                <span className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-app-border bg-app-bg px-4 py-2 text-sm font-semibold text-app-text">
                  {isPro ? 'প্রো শেষে স্বয়ংক্রিয় ফ্রি' : 'আপনার বর্তমান প্ল্যান'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectPro?.('free')}
                  className="min-h-[44px] w-full cursor-pointer rounded-xl border border-brand-forest px-4 py-2 text-sm font-semibold text-brand-forest transition hover:bg-brand-forest/5"
                >
                  বিনামূল্যে নিবন্ধন করুন
                </button>
              )}
            </div>
          </article>

          <article className="flex flex-col justify-between rounded-2xl border-2 border-brand-maroon/30 bg-app-surface p-6 shadow-sm">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Crown className="h-5 w-5 text-brand-maroon" aria-hidden="true" />
                  <h3 className="text-xl font-bold text-app-text">
                    {proPlan?.name || 'Pro'} ({proPlan?.name_bn || 'প্রো'})
                  </h3>
                </div>
                <span className="rounded-full bg-brand-cream px-3 py-1 text-xs font-semibold text-brand-maroon">
                  {isPro ? 'সাবস্ক্রাইব করা আছে' : proPlan?.badge_bn || 'পূর্ণাঙ্গ সুবিধা'}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-baseline gap-2">
                <span className="text-3xl font-bold text-brand-maroon">
                  {activeOption
                    ? formatMoney(activeOption.price, activeOption.currency)
                    : '—'}
                </span>
                {activeOption && (
                  <span className="text-xs font-medium text-app-muted">
                    / {activeOption.duration_label_bn} ({activeOption.currency})
                  </span>
                )}
              </div>

              <p className="mt-3 text-sm leading-relaxed text-app-muted">
                {proPlan?.description_bn ||
                  'বিসিএস প্রিলিমিনারি প্রস্তুতিকে আরও গতিশীল ও সুশৃঙ্খল করতে মাসিক বা বার্ষিক পূর্ণাঙ্গ প্রো অ্যাক্সেস।'}
              </p>

              <ul className="mt-5 space-y-2.5 text-sm text-app-text">
                {proFeatures.map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand-maroon"
                      aria-hidden="true"
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 space-y-2 border-t border-app-border pt-4">
              {isPro ? (
                <>
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="inline-flex min-h-[44px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-brand-sage/40 bg-brand-sage/15 px-4 py-2.5 text-sm font-semibold text-brand-forest"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>সাবস্ক্রাইব করা আছে</span>
                  </button>
                  <p className="text-center text-xs text-app-muted">
                    {subscriptionEndsAt
                      ? `আপনার প্রো মেয়াদ ${formatSubscriptionDate(subscriptionEndsAt)} পর্যন্ত সক্রিয়। মেয়াদ শেষে পুনরায় সাবস্ক্রাইব করতে পারবেন।`
                      : 'আপনার বর্তমান প্রো মেয়াদ শেষ না হওয়া পর্যন্ত পুনরায় ক্রয় করা যাবে না।'}
                  </p>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!simulatedCheckoutEnabled || !activeOption || isCreatingCheckout}
                  onClick={() => onSelectPro?.(activeOption?.billing_cycle || selectedBilling)}
                  className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-maroon px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-maroon/90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isCreatingCheckout && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>
                    {!simulatedCheckoutEnabled
                      ? 'পেমেন্ট সেবা বর্তমানে বন্ধ আছে'
                      : `সাবস্ক্রাইব করুন (${activeOption?.label_bn || ''})`}
                  </span>
                </button>
              )}
            </div>
          </article>
        </div>
      )}
    </section>
  )
}
