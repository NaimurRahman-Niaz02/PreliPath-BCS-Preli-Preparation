import { ArrowRight, Crown, Loader2, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatMoney } from '../../utils/subscriptionFormat.js'

export default function PricingSection({
  plans = [],
  selectedBilling = 'monthly',
  onChangeBilling,
  onSelectPro,
  isAuthenticated = false,
  subscriptionStatus = null,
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

  const isPro = Boolean(subscriptionStatus?.is_pro)

  return (
    <section
      id="plans"
      className="scroll-mt-20 border-t border-app-border bg-app-surface py-12 sm:py-14"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-xl">
            <span className="inline-block rounded-full bg-brand-cream px-3 py-1 text-xs font-semibold text-brand-maroon">
              সাবস্ক্রিপশন প্ল্যান
            </span>
            <h2 className="mt-2.5 text-2xl font-bold text-app-text sm:text-3xl">
              আপনার প্রস্তুতির জন্য উপযুক্ত প্ল্যান বেছে নিন
            </h2>
            <p className="mt-1.5 text-sm text-app-muted">
              প্ল্যাটফর্মের কিছু সুবিধা ধাপে ধাপে চালু করা হবে।
            </p>
          </div>

          <div
            role="group"
            aria-label="প্রো বিলিং সময়কাল"
            className="inline-flex self-start rounded-xl border border-app-border bg-app-bg p-1"
          >
            <button
              type="button"
              onClick={() => onChangeBilling?.('monthly')}
              className={`min-h-[38px] cursor-pointer rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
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
              className={`min-h-[38px] cursor-pointer rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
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
          <div className="mt-7 flex items-center gap-2.5 rounded-xl border border-app-border bg-app-bg p-6 text-sm text-app-muted">
            <Loader2 className="h-5 w-5 animate-spin text-brand-forest" aria-hidden="true" />
            <span>প্ল্যানের তথ্য লোড হচ্ছে...</span>
          </div>
        ) : errorMessage ? (
          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-app-error/30 bg-red-50 p-5 text-sm text-app-error">
            <p>{errorMessage}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-brand-maroon px-4 py-1.5 text-xs font-semibold text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>আবার চেষ্টা করুন</span>
              </button>
            )}
          </div>
        ) : plans.length === 0 ? (
          <div className="mt-7 rounded-xl border border-app-border bg-app-bg p-6 text-sm text-app-muted">
            বর্তমানে কোনো সাবস্ক্রিপশন প্ল্যান তথ্য পাওয়া যায়নি।
          </div>
        ) : (
          <div className="mt-7 space-y-5">
            <div className="grid grid-cols-2 gap-2.5 sm:gap-5">
              <article className="flex flex-col justify-between rounded-xl border border-app-border bg-app-bg p-3.5 sm:p-6">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <h3 className="text-base font-bold text-app-text sm:text-xl">
                      {freePlan?.name || 'Free'} ({freePlan?.name_bn || 'ফ্রি'})
                    </h3>
                    <span className="rounded-md bg-brand-sage/15 px-2 py-0.5 text-[10px] font-semibold text-brand-forest sm:px-2.5 sm:py-1 sm:text-xs">
                      ডিফল্ট
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-baseline gap-1 sm:mt-4 sm:gap-2">
                    <span className="text-xl font-bold text-brand-forest sm:text-3xl">
                      {formatMoney(0, activeOption?.currency || 'BDT')}
                    </span>
                    <span className="text-[11px] text-app-muted sm:text-xs">
                      বিনামূল্যে
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-app-muted sm:mt-3 sm:text-sm">
                    নিবন্ধন করলেই স্বয়ংক্রিয়ভাবে ফ্রি প্ল্যান সক্রিয় হয়।
                  </p>
                </div>

                <div className="mt-4 border-t border-app-border pt-3 sm:mt-6 sm:pt-4">
                  {isAuthenticated ? (
                    <Link
                      to="/account"
                      className="inline-flex min-h-[40px] w-full items-center justify-center rounded-xl border border-app-border bg-app-surface px-2 py-2 text-center text-xs font-semibold text-app-text transition hover:bg-app-bg sm:min-h-[44px] sm:px-4 sm:text-sm"
                    >
                      {isPro ? 'মেয়াদ শেষে ফ্রি' : 'সক্রিয় ফ্রি প্ল্যান'}
                    </Link>
                  ) : (
                    <Link
                      to="/register"
                      className="inline-flex min-h-[40px] w-full items-center justify-center rounded-xl border border-brand-forest bg-app-surface px-2 py-2 text-center text-xs font-semibold text-brand-forest transition hover:bg-brand-forest hover:text-white sm:min-h-[44px] sm:px-4 sm:text-sm"
                    >
                      বিনামূল্যে শুরু করুন
                    </Link>
                  )}
                </div>
              </article>

              <article className="flex flex-col justify-between rounded-xl border-2 border-brand-maroon/35 bg-app-bg p-3.5 sm:p-6">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <Crown
                        className="h-4 w-4 shrink-0 text-brand-maroon sm:h-5 sm:w-5"
                        aria-hidden="true"
                      />
                      <h3 className="text-base font-bold text-app-text sm:text-xl">
                        {proPlan?.name || 'Pro'} ({proPlan?.name_bn || 'প্রো'})
                      </h3>
                    </div>
                    <span className="rounded-md bg-brand-cream px-2 py-0.5 text-[10px] font-semibold text-brand-maroon sm:px-2.5 sm:py-1 sm:text-xs">
                      {activeOption?.label_bn || 'প্রো'}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-baseline gap-1 sm:mt-4 sm:gap-2">
                    <span className="text-xl font-bold text-brand-maroon sm:text-3xl">
                      {activeOption
                        ? formatMoney(activeOption.price, activeOption.currency)
                        : '—'}
                    </span>
                    {activeOption && (
                      <span className="text-[11px] font-medium text-app-muted sm:text-xs">
                        / {activeOption.duration_label_bn}
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-app-muted sm:mt-3 sm:text-sm">
                    মাসিক বা বার্ষিক মেয়াদে সিমুলেটেড চেকআউট সুবিধা।
                  </p>
                </div>

                <div className="mt-4 border-t border-app-border pt-3 sm:mt-6 sm:pt-4">
                  {isAuthenticated && isPro ? (
                    <Link
                      to="/account#subscription"
                      className="inline-flex min-h-[40px] w-full items-center justify-center rounded-xl bg-brand-forest px-2 py-2 text-center text-xs font-semibold text-white transition hover:bg-brand-forest/90 sm:min-h-[44px] sm:px-4 sm:text-sm"
                    >
                      সাবস্ক্রিপশন দেখুন
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        !simulatedCheckoutEnabled || !activeOption || isCreatingCheckout
                      }
                      onClick={() =>
                        onSelectPro?.(activeOption?.billing_cycle || selectedBilling)
                      }
                      className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand-maroon px-2 py-2 text-xs font-semibold text-white transition hover:bg-brand-maroon/90 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-[44px] sm:px-4 sm:text-sm"
                    >
                      {isCreatingCheckout && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      )}
                      <span>
                        {!simulatedCheckoutEnabled ? 'চেকআউট বন্ধ' : 'Pro নিন'}
                      </span>
                    </button>
                  )}
                </div>
              </article>
            </div>

            <div className="flex justify-center">
              <Link
                to="/plans"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-brand-forest bg-app-surface px-5 py-2 text-sm font-semibold text-brand-forest transition hover:bg-brand-forest hover:text-white"
              >
                <span>প্ল্যান সম্পর্কে বিস্তারিত দেখুন</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
