import { CheckCircle2, Crown, Loader2, Sparkles } from 'lucide-react'
import { formatMoney } from '../../utils/subscriptionFormat.js'

export default function PlansSection({
  plans = [],
  selectedBilling = 'monthly',
  onChangeBilling,
  onSelectPro,
  isAuthenticated = false,
  isPro = false,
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

  return (
    <section id="plans" className="scroll-mt-6 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-cream px-3 py-1 text-xs font-semibold text-brand-maroon">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>সাবস্ক্রিপশন প্ল্যান</span>
          </span>
          <h2 className="mt-2.5 text-2xl font-bold text-app-text">
            আপনার প্রস্তুতির জন্য উপযুক্ত প্ল্যান বেছে নিন
          </h2>
          <p className="mt-1 text-sm text-app-muted">
            সব নিবন্ধিত অ্যাকাউন্ট স্বয়ংক্রিয়ভাবে ফ্রি প্ল্যান পায়। প্রো প্ল্যান বর্তমানে ডেমো মূল্য ও সিমুলেটেড চেকআউটের মাধ্যমে সক্রিয় করা যায়।
          </p>
        </div>

        <div
          role="group"
          aria-label="প্রো বিলিং সময়কাল"
          className="inline-flex self-start rounded-xl border border-app-border bg-app-surface p-1"
        >
          <button
            type="button"
            onClick={() => onChangeBilling?.('monthly')}
            className={`min-h-[38px] cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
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
            className={`min-h-[38px] cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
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
                  'নিবন্ধনের সাথে সাথেই স্বয়ংক্রিয়ভাবে সক্রিয় থাকে। কোনো চেকআউটের প্রয়োজন নেই।'}
              </p>

              <ul className="mt-5 space-y-2.5 text-sm text-app-text">
                {(freePlan?.notes_bn || []).map((note) => (
                  <li key={note} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand-sage"
                      aria-hidden="true"
                    />
                    <span>{note}</span>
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
                  {proPlan?.badge_bn || 'ডেমো মূল্য'}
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
                  'সিমুলেটেড চেকআউট ভিত্তিক মাসিক ও বার্ষিক প্রো প্ল্যান।'}
              </p>

              <ul className="mt-5 space-y-2.5 text-sm text-app-text">
                {(proPlan?.notes_bn || []).map((note) => (
                  <li key={note} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand-maroon"
                      aria-hidden="true"
                    />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 space-y-2 border-t border-app-border pt-4">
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
                    ? 'সিমুলেটেড চেকআউট বন্ধ আছে'
                    : isPro
                      ? `প্রো মেয়াদ বাড়ান (${activeOption?.label_bn || ''})`
                      : `প্রো আপগ্রেড করুন (${activeOption?.label_bn || ''})`}
                </span>
              </button>
              <p className="text-center text-[11px] text-app-muted">
                সিমুলেটেড চেকআউট — কোনো বাস্তব অর্থ কাটা হবে না।
              </p>
            </div>
          </article>
        </div>
      )}
    </section>
  )
}
