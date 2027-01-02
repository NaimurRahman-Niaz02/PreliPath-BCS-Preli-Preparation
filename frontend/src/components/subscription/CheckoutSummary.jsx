import { useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Crown,
  Home,
  Loader2,
  Lock,
  ReceiptText,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  DEFAULT_PRO_FEATURES_BN,
  formatBillingCycleLabel,
  formatMoney,
  formatSubscriptionDate,
} from '../../utils/subscriptionFormat.js'

function formatCardNumberInput(value) {
  const digits = value.replace(/\D/g, '').slice(0, 16)
  return digits.replace(/(.{4})/g, '$1 ').trim()
}

function formatExpiryInput(value) {
  const digits = value.replace(/\D/g, '').slice(0, 4)
  if (digits.length <= 2) {
    return digits
  }
  return `${digits.slice(0, 2)}/${digits.slice(2)}`
}

export default function CheckoutSummary({
  checkout,
  proFeatures = DEFAULT_PRO_FEATURES_BN,
  step = 'summary',
  onProceedToPayment,
  onBackToSummary,
  onConfirm,
  onCancel,
  isConfirming = false,
  isCancelling = false,
  confirmationMessage = '',
  errorMessage = '',
}) {
  const [cardholderName, setCardholderName] = useState('')
  const [cardNumber, setCardNumber] = useState('')
  const [expiry, setExpiry] = useState('')
  const [cvv, setCvv] = useState('')
  const [cardErrors, setCardErrors] = useState({})

  if (!checkout) {
    return null
  }

  const isPending = checkout.status === 'pending'
  const isCompleted = checkout.status === 'successful'
  const isCancelled = checkout.status === 'cancelled'
  const isExpired = checkout.status === 'expired'

  const effectiveStep = isCompleted
    ? 'receipt'
    : isPending && step === 'payment'
      ? 'payment'
      : 'summary'

  const featuresList =
    Array.isArray(proFeatures) && proFeatures.length > 0
      ? proFeatures
      : DEFAULT_PRO_FEATURES_BN

  const validateAndSubmitCard = (event) => {
    event.preventDefault()
    if (isConfirming) {
      return
    }

    const errors = {}
    const trimmedName = cardholderName.trim()
    const cardDigits = cardNumber.replace(/\D/g, '')
    const expiryMatch = expiry.match(/^(\d{2})\/(\d{2})$/)
    const cvvDigits = cvv.replace(/\D/g, '')

    if (trimmedName.length < 2) {
      errors.cardholderName = 'কার্ডধারীর পূর্ণ নাম লিখুন।'
    }
    if (cardDigits.length < 13 || cardDigits.length > 16) {
      errors.cardNumber = 'সঠিক কার্ড নম্বর লিখুন (১৩ থেকে ১৬ সংখ্যা)।'
    }
    if (!expiryMatch) {
      errors.expiry = 'মেয়াদ MM/YY ফরম্যাটে লিখুন।'
    } else {
      const month = Number(expiryMatch[1])
      if (month < 1 || month > 12) {
        errors.expiry = 'সঠিক মাস (01–12) উল্লেখ করুন।'
      }
    }
    if (cvvDigits.length < 3 || cvvDigits.length > 4) {
      errors.cvv = 'সঠিক ৩ বা ৪ সংখ্যার CVV লিখুন।'
    }

    if (Object.keys(errors).length > 0) {
      setCardErrors(errors)
      return
    }

    setCardErrors({})
    onConfirm?.()
  }

  return (
    <div className="rounded-2xl border border-app-border bg-app-surface p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-app-border pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-maroon/10 text-brand-maroon">
            {effectiveStep === 'payment' ? (
              <CreditCard className="h-5 w-5" aria-hidden="true" />
            ) : effectiveStep === 'receipt' ? (
              <ReceiptText className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Crown className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h1 className="text-xl font-bold text-app-text">
              {effectiveStep === 'payment'
                ? 'কার্ডের মাধ্যমে পেমেন্ট করুন'
                : effectiveStep === 'receipt'
                  ? 'পেমেন্ট সফল ও রসিদ'
                  : 'প্রো সাবস্ক্রিপশন সারসংক্ষেপ'}
            </h1>
            <p className="mt-0.5 text-xs text-app-muted">
              অর্ডার রেফারেন্স:{' '}
              <span className="font-mono text-app-text">
                {checkout.transaction_reference}
              </span>
            </p>
          </div>
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            isCompleted
              ? 'bg-brand-sage/15 text-brand-forest'
              : isPending
                ? 'bg-brand-cream text-brand-maroon'
                : 'bg-brand-maroon/10 text-brand-maroon'
          }`}
        >
          {isCompleted
            ? 'সফল (সক্রিয়)'
            : isPending
              ? effectiveStep === 'payment'
                ? 'ধাপ ২ / ২ — পেমেন্ট'
                : 'ধাপ ১ / ২ — সারসংক্ষেপ'
              : isCancelled
                ? 'বাতিল হয়েছে'
                : 'মেয়াদোত্তীর্ণ'}
        </span>
      </div>

      {errorMessage && (
        <div className="mt-4 rounded-xl border border-app-error/30 bg-red-50 p-3.5 text-xs font-medium text-app-error">
          {errorMessage}
        </div>
      )}

      {(isCancelled || isExpired) && (
        <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-brand-maroon/25 bg-brand-maroon/5 p-4 text-xs text-brand-maroon">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="font-medium">
            {isCancelled
              ? 'এই চেকআউটটি বাতিল করা হয়েছে। কোনো সাবস্ক্রিপশন পরিবর্তন হয়নি।'
              : 'এই চেকআউট সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে প্ল্যান পেজ থেকে নতুন করে শুরু করুন।'}
          </p>
        </div>
      )}

      {effectiveStep === 'summary' && (
        <div className="mt-5 space-y-6">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <dt className="text-xs text-app-muted">মোট খরচ</dt>
              <dd className="mt-1 text-lg font-bold text-brand-maroon">
                {formatMoney(checkout.amount, checkout.currency)} ({checkout.currency})
              </dd>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <dt className="text-xs text-app-muted">সময়কাল (Duration)</dt>
              <dd className="mt-1 text-sm font-bold text-app-text">
                {formatBillingCycleLabel(checkout.billing_cycle)}
              </dd>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <dt className="text-xs text-app-muted">শুরুর তারিখ</dt>
              <dd className="mt-1 text-sm font-semibold text-app-text">
                {formatSubscriptionDate(checkout.estimated_starts_at)}
              </dd>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <dt className="text-xs text-app-muted">শেষের তারিখ</dt>
              <dd className="mt-1 text-sm font-semibold text-app-text">
                {formatSubscriptionDate(checkout.estimated_ends_at)}
              </dd>
            </div>
          </dl>

          <div className="rounded-2xl border border-brand-sage/25 bg-brand-cream/25 p-5">
            <h2 className="text-sm font-bold text-app-text">
              প্রো প্ল্যানে আপনি যে সুবিধাসমূহ পাবেন
            </h2>
            <ul className="mt-3 space-y-2.5 text-sm text-app-text">
              {featuresList.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-brand-forest"
                    aria-hidden="true"
                  />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 border-t border-app-border pt-5">
            {isPending ? (
              <>
                <button
                  type="button"
                  onClick={() => onProceedToPayment?.()}
                  disabled={isCancelling}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-maroon px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-maroon/90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>সাবস্ক্রাইব করুন</span>
                </button>

                <button
                  type="button"
                  onClick={onCancel}
                  disabled={isCancelling}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-maroon/30 px-4 py-2.5 text-sm font-semibold text-brand-maroon transition hover:bg-brand-maroon/5 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isCancelling && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>বাতিল করুন</span>
                </button>
              </>
            ) : (
              <Link
                to="/plans"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/90"
              >
                প্ল্যান পেজে যান
              </Link>
            )}

            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-app-border bg-app-surface px-4 py-2.5 text-sm font-semibold text-app-text transition hover:bg-app-bg"
            >
              হোমে ফিরে যান
            </Link>
          </div>
        </div>
      )}

      {effectiveStep === 'payment' && (
        <form onSubmit={validateAndSubmitCard} noValidate className="mt-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-app-border bg-app-bg px-4 py-3 text-xs">
            <span className="font-semibold text-app-text">
              PreliPath Pro — {formatBillingCycleLabel(checkout.billing_cycle)}
            </span>
            <span className="text-sm font-bold text-brand-maroon">
              মোট: {formatMoney(checkout.amount, checkout.currency)}
            </span>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="cardholder-name"
                className="block text-xs font-semibold text-app-text"
              >
                কার্ডধারীর নাম
              </label>
              <input
                id="cardholder-name"
                type="text"
                autoComplete="cc-name"
                value={cardholderName}
                onChange={(event) => {
                  setCardholderName(event.target.value)
                  if (cardErrors.cardholderName) {
                    setCardErrors((prev) => ({ ...prev, cardholderName: '' }))
                  }
                }}
                placeholder="যেমন: Naimur Rahman"
                disabled={isConfirming}
                className="mt-1.5 w-full rounded-xl border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-text outline-hidden transition focus:border-brand-forest focus:bg-app-surface"
              />
              {cardErrors.cardholderName && (
                <p className="mt-1 text-xs text-app-error">{cardErrors.cardholderName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="card-number"
                className="block text-xs font-semibold text-app-text"
              >
                কার্ড নম্বর
              </label>
              <div className="relative mt-1.5">
                <input
                  id="card-number"
                  type="text"
                  inputMode="numeric"
                  autoComplete="cc-number"
                  value={cardNumber}
                  onChange={(event) => {
                    setCardNumber(formatCardNumberInput(event.target.value))
                    if (cardErrors.cardNumber) {
                      setCardErrors((prev) => ({ ...prev, cardNumber: '' }))
                    }
                  }}
                  placeholder="0000 0000 0000 0000"
                  disabled={isConfirming}
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3.5 py-2.5 pr-10 font-mono text-sm text-app-text outline-hidden transition focus:border-brand-forest focus:bg-app-surface"
                />
                <CreditCard
                  className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-app-muted"
                  aria-hidden="true"
                />
              </div>
              {cardErrors.cardNumber && (
                <p className="mt-1 text-xs text-app-error">{cardErrors.cardNumber}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="card-expiry"
                  className="block text-xs font-semibold text-app-text"
                >
                  মেয়াদ (MM/YY)
                </label>
                <input
                  id="card-expiry"
                  type="text"
                  inputMode="numeric"
                  autoComplete="cc-exp"
                  value={expiry}
                  onChange={(event) => {
                    setExpiry(formatExpiryInput(event.target.value))
                    if (cardErrors.expiry) {
                      setCardErrors((prev) => ({ ...prev, expiry: '' }))
                    }
                  }}
                  placeholder="MM/YY"
                  disabled={isConfirming}
                  className="mt-1.5 w-full rounded-xl border border-app-border bg-app-bg px-3.5 py-2.5 font-mono text-sm text-app-text outline-hidden transition focus:border-brand-forest focus:bg-app-surface"
                />
                {cardErrors.expiry && (
                  <p className="mt-1 text-xs text-app-error">{cardErrors.expiry}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="card-cvv"
                  className="block text-xs font-semibold text-app-text"
                >
                  CVV / CVC
                </label>
                <input
                  id="card-cvv"
                  type="password"
                  inputMode="numeric"
                  autoComplete="cc-csc"
                  maxLength={4}
                  value={cvv}
                  onChange={(event) => {
                    setCvv(event.target.value.replace(/\D/g, '').slice(0, 4))
                    if (cardErrors.cvv) {
                      setCardErrors((prev) => ({ ...prev, cvv: '' }))
                    }
                  }}
                  placeholder="123"
                  disabled={isConfirming}
                  className="mt-1.5 w-full rounded-xl border border-app-border bg-app-bg px-3.5 py-2.5 font-mono text-sm text-app-text outline-hidden transition focus:border-brand-forest focus:bg-app-surface"
                />
                {cardErrors.cvv && (
                  <p className="mt-1 text-xs text-app-error">{cardErrors.cvv}</p>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-app-muted">
            <Lock className="h-3.5 w-3.5 text-brand-forest" aria-hidden="true" />
            <span>সুরক্ষিত অনলাইন পেমেন্ট গেটওয়ে</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 border-t border-app-border pt-5">
            <button
              type="submit"
              disabled={isConfirming}
              aria-busy={isConfirming}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-forest px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/90 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isConfirming && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>
                {isConfirming
                  ? 'কেনা হচ্ছে...'
                  : `কিনুন (${formatMoney(checkout.amount, checkout.currency)})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onBackToSummary?.()}
              disabled={isConfirming}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-app-border bg-app-surface px-4 py-2.5 text-sm font-semibold text-app-text transition hover:bg-app-bg disabled:cursor-not-allowed disabled:opacity-60"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>পেছনে যান</span>
            </button>
          </div>
        </form>
      )}

      {effectiveStep === 'receipt' && (
        <div className="mt-5 space-y-6">
          <div className="flex items-start gap-3 rounded-xl border border-brand-sage/40 bg-brand-sage/10 p-4 text-xs text-brand-forest">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">
                {confirmationMessage ||
                  'পেমেন্ট সফল হয়েছে! আপনার প্রো সাবস্ক্রিপশন এখন সক্রিয়।'}
              </p>
              <p className="mt-1">
                নিচে আপনার পেমেন্ট রসিদ সংরক্ষিত হয়েছে। এখন থেকেই সকল প্রো সুবিধা ব্যবহার করতে পারবেন।
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-app-border bg-app-bg p-5">
            <div className="flex items-center justify-between gap-2 border-b border-app-border pb-3">
              <div className="flex items-center gap-2">
                <ReceiptText className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                <h2 className="text-sm font-bold text-app-text">পেমেন্ট রসিদ</h2>
              </div>
              <span className="rounded-full bg-brand-sage/15 px-2.5 py-0.5 text-[11px] font-semibold text-brand-forest">
                পরিশোধিত
              </span>
            </div>

            <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-app-muted">রসিদ নম্বর</dt>
                <dd className="mt-0.5 font-mono font-semibold text-app-text">
                  {checkout.transaction_reference}
                </dd>
              </div>
              <div>
                <dt className="text-app-muted">প্ল্যান ও সময়কাল</dt>
                <dd className="mt-0.5 font-semibold text-app-text">
                  PreliPath Pro — {formatBillingCycleLabel(checkout.billing_cycle)}
                </dd>
              </div>
              <div>
                <dt className="text-app-muted">পরিশোধিত অর্থ</dt>
                <dd className="mt-0.5 font-bold text-brand-maroon">
                  {formatMoney(checkout.amount, checkout.currency)} ({checkout.currency})
                </dd>
              </div>
              <div>
                <dt className="text-app-muted">সাবস্ক্রিপশন মেয়াদ</dt>
                <dd className="mt-0.5 font-medium text-app-text">
                  {formatSubscriptionDate(checkout.estimated_starts_at)} —{' '}
                  {formatSubscriptionDate(checkout.estimated_ends_at)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 border-t border-app-border pt-5">
            <Link
              to="/account#subscription"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/90"
            >
              <ReceiptText className="h-4 w-4" aria-hidden="true" />
              <span>রসিদ দেখুন</span>
            </Link>

            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-app-border bg-app-surface px-5 py-2.5 text-sm font-semibold text-app-text transition hover:bg-app-bg"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>হোমে যান</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
