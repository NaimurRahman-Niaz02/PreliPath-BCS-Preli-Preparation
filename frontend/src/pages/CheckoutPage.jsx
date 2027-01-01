import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import AppShell from '../components/layout/AppShell'
import CheckoutSummary from '../components/subscription/CheckoutSummary'
import {
  cancelCheckout,
  confirmCheckout,
  createCheckout,
  getCheckoutSession,
} from '../services/api/subscriptionService'

export default function CheckoutPage() {
  const { checkoutId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const [checkout, setCheckout] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isConfirming, setIsConfirming] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [confirmationMessage, setConfirmationMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  const initiatedBillingRef = useRef(null)

  const loadCheckout = useCallback(async (id) => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const data = await getCheckoutSession(id)
      setCheckout(data)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'চেকআউটের তথ্য লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [])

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
    createCheckout({ planCode: 'PRO', billingCycle })
      .then((session) => {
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
  }, [checkoutId, loadCheckout, navigate, searchParams])

  const handleConfirm = async () => {
    if (!checkout?.id) {
      return
    }
    setIsConfirming(true)
    setErrorMessage('')
    try {
      const result = await confirmCheckout(checkout.id)
      setCheckout(result.checkout)
      setConfirmationMessage(result.message)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'সিমুলেটেড পেমেন্ট নিশ্চিত করা যায়নি।'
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
            <span>সিমুলেটেড চেকআউট প্রস্তুত হচ্ছে...</span>
          </div>
        ) : checkout ? (
          <CheckoutSummary
            checkout={checkout}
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
              to="/account"
              className="inline-flex min-h-[40px] items-center rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white"
            >
              অ্যাকাউন্ট পেজে ফিরে যান
            </Link>
          </div>
        )}
      </div>
    </AppShell>
  )
}
