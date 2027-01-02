import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Loader2 } from 'lucide-react'
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import AppShell from '../components/layout/AppShell'
import CheckoutSummary from '../components/subscription/CheckoutSummary'
import {
  cancelCheckout,
  confirmCheckout,
  createCheckout,
  getCheckoutSession,
  getMySubscription,
  getSubscriptionPlans,
} from '../services/api/subscriptionService'
import {
  DEFAULT_PRO_FEATURES_BN,
  formatSubscriptionDate,
} from '../utils/subscriptionFormat'

export default function CheckoutPage() {
  const { checkoutId } = useParams()
  const { pathname } = useLocation()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const isPaymentStep = pathname.endsWith('/payment')

  const [checkout, setCheckout] = useState(null)
  const [proFeatures, setProFeatures] = useState(DEFAULT_PRO_FEATURES_BN)
  const [activeProEndsAt, setActiveProEndsAt] = useState(null)
  const [alreadySubscribedPro, setAlreadySubscribedPro] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isConfirming, setIsConfirming] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [confirmationMessage, setConfirmationMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  const initiatedBillingRef = useRef(null)

  const syncProFeatures = useCallback((plansRes) => {
    const proPlan = (plansRes?.plans || []).find((plan) => plan.code === 'PRO')
    if (proPlan?.notes_bn?.length > 0) {
      setProFeatures(proPlan.notes_bn)
    }
  }, [])

  const loadCheckout = useCallback(
    async (id) => {
      setIsLoading(true)
      setErrorMessage('')
      setAlreadySubscribedPro(false)
      try {
        const [sessionData, plansRes] = await Promise.all([
          getCheckoutSession(id),
          getSubscriptionPlans().catch(() => null),
        ])
        syncProFeatures(plansRes)
        setCheckout(sessionData)
      } catch (error) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'চেকআউটের তথ্য লোড করা যায়নি।'
        )
      } finally {
        setIsLoading(false)
      }
    },
    [syncProFeatures]
  )

  useEffect(() => {
    if (checkoutId) {
      loadCheckout(checkoutId)
      return
    }

    const billingCycle = searchParams.get('billing') === 'yearly' ? 'yearly' : 'monthly'
    if (initiatedBillingRef.current === billingCycle) {
      return
    }
    initiatedBillingRef.current = billingCycle

    let active = true
    setIsLoading(true)
    setErrorMessage('')
    setAlreadySubscribedPro(false)

    Promise.all([
      getMySubscription().catch(() => null),
      getSubscriptionPlans().catch(() => null),
    ])
      .then(async ([statusRes, plansRes]) => {
        if (!active) {
          return
        }
        syncProFeatures(plansRes)
        if (statusRes?.is_pro) {
          setAlreadySubscribedPro(true)
          setActiveProEndsAt(statusRes?.subscription?.ends_at || null)
          setIsLoading(false)
          return
        }

        const session = await createCheckout({ planCode: 'PRO', billingCycle })
        if (!active) {
          return
        }
        setCheckout(session)
        setIsLoading(false)
        navigate(`/checkout/${session.id}`, { replace: true })
      })
      .catch((error) => {
        if (!active) {
          return
        }
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'চেকআউট শুরু করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
        )
        setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [checkoutId, loadCheckout, navigate, searchParams, syncProFeatures])

  const handleConfirm = async () => {
    if (!checkout?.id) {
      return
    }
    setIsConfirming(true)
    setErrorMessage('')
    try {
      const [result] = await Promise.all([
        confirmCheckout(checkout.id),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ])
      setCheckout(result.checkout)
      setConfirmationMessage(result.message)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'পেমেন্ট সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
      )
      await loadCheckout(checkout.id)
    } finally {
      setIsConfirming(false)
    }
  }

  const handleCancel = async () => {
    if (!checkout?.id) {
      return
    }
    setIsCancelling(true)
    setErrorMessage('')
    try {
      const updated = await cancelCheckout(checkout.id)
      setCheckout(updated)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'চেকআউট বাতিল করা যায়নি।'
      )
    } finally {
      setIsCancelling(false)
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-5">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-app-border bg-app-surface p-10 text-sm text-app-muted shadow-xs">
            <Loader2 className="h-5 w-5 animate-spin text-brand-forest" aria-hidden="true" />
            <span>সাবস্ক্রিপশন চেকআউট প্রস্তুত হচ্ছে...</span>
          </div>
        ) : alreadySubscribedPro ? (
          <div className="space-y-4 rounded-2xl border border-brand-sage/40 bg-app-surface p-6 shadow-sm sm:p-8">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-sage/15 text-brand-forest">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-app-text">সাবস্ক্রাইব করা আছে</h1>
                <p className="mt-1 text-sm text-app-muted">
                  {activeProEndsAt
                    ? `আপনার প্রো সাবস্ক্রিপশন ইতিমধ্যেই ${formatSubscriptionDate(activeProEndsAt)} পর্যন্ত সক্রিয় রয়েছে। বর্তমান মেয়াদ শেষ না হওয়া পর্যন্ত নতুন করে সাবস্ক্রাইব করা যাবে না।`
                    : 'আপনার প্রো সাবস্ক্রিপশন ইতিমধ্যেই সক্রিয় রয়েছে। বর্তমান মেয়াদ শেষ না হওয়া পর্যন্ত পুনরায় ক্রয় করা যাবে না।'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                to="/account#subscription"
                className="inline-flex min-h-[42px] items-center rounded-xl bg-brand-forest px-5 py-2 text-sm font-semibold text-white transition hover:bg-brand-forest/90"
              >
                সাবস্ক্রিপশন দেখুন
              </Link>
              <Link
                to="/plans"
                className="inline-flex min-h-[42px] items-center rounded-xl border border-app-border bg-app-bg px-4 py-2 text-sm font-semibold text-app-text transition hover:bg-app-surface"
              >
                প্ল্যান পেজে ফিরে যান
              </Link>
            </div>
          </div>
        ) : checkout ? (
          <CheckoutSummary
            checkout={checkout}
            proFeatures={proFeatures}
            step={isPaymentStep ? 'payment' : 'summary'}
            onProceedToPayment={() => navigate(`/checkout/${checkout.id}/payment`)}
            onBackToSummary={() => navigate(`/checkout/${checkout.id}`)}
            onConfirm={handleConfirm}
            onCancel={handleCancel}
            isConfirming={isConfirming}
            isCancelling={isCancelling}
            confirmationMessage={confirmationMessage}
            errorMessage={errorMessage}
          />
        ) : (
          <div className="space-y-4 rounded-2xl border border-app-error/30 bg-red-50 p-6 text-sm text-app-error">
            <p>{errorMessage || 'চেকআউট সেশনটি পাওয়া যায়নি।'}</p>
            <Link
              to="/plans"
              className="inline-flex min-h-[40px] items-center rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white"
            >
              প্ল্যান পেজে ফিরে যান
            </Link>
          </div>
        )}
      </div>
    </AppShell>
  )
}
