import { useCallback, useEffect, useState } from 'react'
import HeroSection from '../components/landing/HeroSection'
import HowItWorksSection from '../components/landing/HowItWorksSection'
import PlatformFeaturesSection from '../components/landing/PlatformFeaturesSection'
import PlatformIntroSection from '../components/landing/PlatformIntroSection'
import PricingSection from '../components/landing/PricingSection'
import TodaysExamSection from '../components/landing/TodaysExamSection'
import PublicLayout from '../components/layout/PublicLayout'
import { useAuth } from '../hooks/useAuth'
import {
  getCachedMySubscription,
  getMySubscription,
  getSubscriptionPlans,
} from '../services/api/subscriptionService'

export default function LandingPage() {
  const { isAuthenticated, user } = useAuth()
  const userId = user?.id ?? null

  const [plans, setPlans] = useState([])
  const [simulatedCheckoutEnabled, setSimulatedCheckoutEnabled] = useState(true)
  const [selectedBilling, setSelectedBilling] = useState('monthly')
  const [isLoadingPlans, setIsLoadingPlans] = useState(true)
  const [plansError, setPlansError] = useState('')

  const initialCachedSubscription = isAuthenticated
    ? getCachedMySubscription(userId)
    : null
  const [subscriptionStatus, setSubscriptionStatus] = useState(
    initialCachedSubscription
  )
  const [isLoadingSubscription, setIsLoadingSubscription] = useState(
    Boolean(isAuthenticated && !initialCachedSubscription)
  )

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
    const existingCache = getCachedMySubscription(userId)
    if (existingCache) {
      setSubscriptionStatus(existingCache)
      setIsLoadingSubscription(false)
      return undefined
    }
    let active = true
    setIsLoadingSubscription(true)
    getMySubscription({ cacheUserId: userId })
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
  }, [isAuthenticated, userId])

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

        <PricingSection
          plans={plans}
          selectedBilling={selectedBilling}
          onChangeBilling={setSelectedBilling}
          isAuthenticated={isAuthenticated}
          subscriptionStatus={subscriptionStatus}
          isLoading={isLoadingPlans}
          errorMessage={plansError}
          simulatedCheckoutEnabled={simulatedCheckoutEnabled}
          onRetry={loadPlans}
        />
      </main>
    </PublicLayout>
  )
}
