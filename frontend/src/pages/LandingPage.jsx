import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import HeroSection from '../components/landing/HeroSection'
import HowItWorksSection from '../components/landing/HowItWorksSection'
import PlatformFeaturesSection from '../components/landing/PlatformFeaturesSection'
import PlatformIntroSection from '../components/landing/PlatformIntroSection'
import PricingSection from '../components/landing/PricingSection'
import TodaysExamSection from '../components/landing/TodaysExamSection'
import PublicLayout from '../components/layout/PublicLayout'
import { useAuth } from '../hooks/useAuth'
import {
  createCheckout,
  getMySubscription,
  getSubscriptionPlans,
} from '../services/api/subscriptionService'

export default function LandingPage() {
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
      .then((data) => {
        if (active) {
          setSubscriptionStatus(data)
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

  const handleSelectPro = async (billingCycle) => {
    setCheckoutError('')
    const chosenCycle = billingCycle === 'yearly' ? 'yearly' : 'monthly'

    if (!isAuthenticated) {
      navigate(`/checkout?billing=${chosenCycle}`)
      return
    }

    setIsCreatingCheckout(true)
    try {
      const session = await createCheckout({
        planCode: 'PRO',
        billingCycle: chosenCycle,
      })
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
      <main>
        <HeroSection />
        <TodaysExamSection />
        <PlatformIntroSection />
        <PlatformFeaturesSection />
        <HowItWorksSection />

        {checkoutError && (
          <div className="mx-auto max-w-6xl px-4 pb-4 sm:px-6">
            <div className="rounded-xl border border-app-error/30 bg-red-50 p-4 text-sm text-app-error">
              {checkoutError}
            </div>
          </div>
        )}

        <PricingSection
          plans={plans}
          selectedBilling={selectedBilling}
          onChangeBilling={setSelectedBilling}
          onSelectPro={handleSelectPro}
          isAuthenticated={isAuthenticated}
          subscriptionStatus={subscriptionStatus}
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
