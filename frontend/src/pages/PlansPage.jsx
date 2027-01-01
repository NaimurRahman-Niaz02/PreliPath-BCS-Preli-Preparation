import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import PublicLayout from '../components/layout/PublicLayout'
import PlansSection from '../components/subscription/PlansSection'
import { useAuth } from '../hooks/useAuth'
import {
  createCheckout,
  getMySubscription,
  getSubscriptionPlans,
} from '../services/api/subscriptionService'

export default function PlansPage() {
  const navigate = useNavigate()
  const { isAuthenticated } = useAuth()

  const [plans, setPlans] = useState([])
  const [simulatedCheckoutEnabled, setSimulatedCheckoutEnabled] = useState(true)
  const [selectedBilling, setSelectedBilling] = useState('monthly')
  const [isLoadingPlans, setIsLoadingPlans] = useState(true)
  const [plansError, setPlansError] = useState('')

  const [subscriptionStatus, setSubscriptionStatus] = useState(null)
  const [isLoadingSubscription, setIsLoadingSubscription] = useState(false)
  const [isCreatingCheckout, setIsCreatingCheckout] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')

  const loadPlans = useCallback(async () => {
    setIsLoadingPlans(true)
    setPlansError('')
    try {
      const catalog = await getSubscriptionPlans()
      setPlans(Array.isArray(catalog?.plans) ? catalog.plans : [])
      setSimulatedCheckoutEnabled(Boolean(catalog?.simulated_checkout_enabled ?? true))
    } catch (error) {
      setPlansError(
        error instanceof Error
          ? error.message
          : 'প্ল্যানের তথ্য লোড করা যায়নি।'
      )
    } finally {
      setIsLoadingPlans(false)
    }
  }, [])

  useEffect(() => {
    loadPlans()
  }, [loadPlans])

  useEffect(() => {
    if (!isAuthenticated) {
      setSubscriptionStatus(null)
      setIsLoadingSubscription(false)
      return undefined
    }
    let active = true
    setIsLoadingSubscription(true)
    getMySubscription()
      .then((res) => {
        if (active) {
          setSubscriptionStatus(res)
        }
      })
      .catch(() => {
        if (active) {
          setSubscriptionStatus(null)
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingSubscription(false)
        }
      })
    return () => {
      active = false
    }
  }, [isAuthenticated])

  const handleSelectPro = async (action) => {
    setCheckoutError('')
    if (action === 'free') {
      navigate('/register')
      return
    }
    const billingCycle = action === 'yearly' ? 'yearly' : 'monthly'
    if (!isAuthenticated) {
      navigate(`/checkout?billing=${billingCycle}`)
      return
    }
    setIsCreatingCheckout(true)
    try {
      const session = await createCheckout({ planCode: 'PRO', billingCycle })
      navigate(`/checkout/${session.id}`)
    } catch (error) {
      setCheckoutError(
        error instanceof Error
          ? error.message
          : 'চেকআউট শুরু করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
      )
    } finally {
      setIsCreatingCheckout(false)
    }
  }

  return (
    <PublicLayout
      manageSubscriptionFetch={false}
      externalSubscriptionStatus={subscriptionStatus}
      externalLoadingSubscription={isLoadingSubscription}
    >
      <main className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-app-text sm:text-3xl">
              প্ল্যান ও সাবস্ক্রিপশন বিস্তারিত
            </h1>
            <p className="mt-1 text-sm text-app-muted">
              Free এবং Pro প্ল্যানের শর্তাবলি, বিলিং সময়কাল এবং সিমুলেটেড চেকআউটের বিস্তারিত তথ্য।
            </p>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-[40px] items-center rounded-xl border border-app-border bg-app-surface px-4 py-2 text-xs font-semibold text-app-text transition hover:bg-app-bg sm:text-sm"
          >
            হোমে ফিরে যান
          </Link>
        </div>

        {checkoutError && (
          <div className="rounded-xl border border-app-error/30 bg-red-50 p-4 text-sm text-app-error">
            {checkoutError}
          </div>
        )}

        <PlansSection
          plans={plans}
          selectedBilling={selectedBilling}
          onChangeBilling={setSelectedBilling}
          onSelectPro={handleSelectPro}
          isAuthenticated={isAuthenticated}
          isPro={Boolean(subscriptionStatus?.is_pro)}
          isLoading={isLoadingPlans}
          isCreatingCheckout={isCreatingCheckout}
          errorMessage={plansError}
          simulatedCheckoutEnabled={simulatedCheckoutEnabled}
          onRetry={loadPlans}
        />
      </main>
    </PublicLayout>
  )
}
