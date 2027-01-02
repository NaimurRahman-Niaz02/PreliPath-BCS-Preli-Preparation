import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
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
    if (subscriptionStatus?.is_pro) {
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
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-2xl font-bold text-app-text sm:text-3xl">
            প্ল্যান ও সাবস্ক্রিপশন বিস্তারিত
          </h1>
          <p className="mt-1.5 text-sm text-app-muted">
            সব নিবন্ধিত অ্যাকাউন্ট স্বয়ংক্রিয়ভাবে ফ্রি প্ল্যান পায়। পূর্ণাঙ্গ AI বিশ্লেষণ, স্টাডি প্ল্যান ও প্রিমিয়াম প্রস্তুতির জন্য প্রো প্ল্যান বেছে নিন।
          </p>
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
          subscriptionEndsAt={subscriptionStatus?.subscription?.ends_at || null}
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
