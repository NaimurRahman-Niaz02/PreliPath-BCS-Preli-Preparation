import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createServer } from 'vite'
import { ApiError } from '../src/services/api/apiClient.js'
import {
  cancelCheckout,
  cancelMySubscription,
  confirmCheckout,
  createCheckout,
  getMySubscription,
  getMyTransactions,
  getSubscriptionPlans,
} from '../src/services/api/subscriptionService.js'

const samplePlans = [
  {
    code: 'FREE',
    name: 'Free',
    name_bn: 'ফ্রি',
    badge_bn: 'ডিফল্ট প্ল্যান',
    description_bn: 'ডিফল্ট ফ্রি প্ল্যান।',
    is_default_free: true,
    billing_options: [],
    notes_bn: ['কোনো মেয়াদ নেই'],
  },
  {
    code: 'PRO',
    name: 'Pro',
    name_bn: 'প্রো',
    badge_bn: 'সিমুলেটেড চেকআউট',
    description_bn: 'মাসিক ও বার্ষিক প্রো প্ল্যান।',
    is_default_free: false,
    billing_options: [
      {
        billing_cycle: 'monthly',
        label: 'Monthly',
        label_bn: 'মাসিক',
        duration_months: 1,
        duration_label_bn: '১ ক্যালেন্ডার মাস',
        price: '199.00',
        currency: 'BDT',
      },
      {
        billing_cycle: 'yearly',
        label: 'Yearly',
        label_bn: 'বার্ষিক',
        duration_months: 12,
        duration_label_bn: '১ ক্যালেন্ডার বছর',
        price: '1990.00',
        currency: 'BDT',
      },
    ],
    notes_bn: ['মেয়াদ শেষে স্বয়ংক্রিয়ভাবে ফ্রি প্ল্যানে ফিরে আসে'],
  },
]

test('subscriptionService calls backend endpoints and propagates ApiError cleanly', async () => {
  const calls = []
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, method: init?.method || 'GET', body: init?.body })
      if (url.endsWith('/subscriptions/plans')) {
        return new Response(
          JSON.stringify({ plans: samplePlans, simulated_checkout_enabled: true }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      if (url.endsWith('/subscriptions/checkout/fail-id/confirm')) {
        return new Response(
          JSON.stringify({
            status: 'checkout_expired',
            code: 'checkout_expired',
            message: 'চেকআউট সেশনের মেয়াদ শেষ হয়েছে।',
          }),
          { status: 410, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const plansRes = await getSubscriptionPlans()
    assert.equal(plansRes.plans.length, 2)

    await getMySubscription()
    await getMyTransactions()
    await createCheckout({ planCode: 'PRO', billingCycle: 'yearly' })
    await confirmCheckout('chk-1')
    await cancelCheckout('chk-1')
    await cancelMySubscription()

    assert.equal(calls[3].method, 'POST')
    assert.equal(calls[3].body, JSON.stringify({ plan_code: 'PRO', billing_cycle: 'yearly' }))
    assert.ok(calls[4].url.endsWith('/subscriptions/checkout/chk-1/confirm'))
    assert.ok(calls[5].url.endsWith('/subscriptions/checkout/chk-1/cancel'))
    assert.ok(calls[6].url.endsWith('/subscriptions/me/cancel'))

    await assert.rejects(
      () => confirmCheckout('fail-id'),
      (err) =>
        err instanceof ApiError &&
        err.status === 410 &&
        err.code === 'checkout_expired' &&
        err.message.includes('মেয়াদ শেষ')
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('subscription UI components render Free, Pro, Cancelled, Expired, Checkout, and Transaction states', async () => {
  const vite = await createServer({
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  })

  try {
    const [
      { default: PlansSection },
      { default: SubscriptionCard },
      { default: TransactionHistory },
      { default: CheckoutSummary },
    ] = await Promise.all([
      vite.ssrLoadModule('/src/components/subscription/PlansSection.jsx'),
      vite.ssrLoadModule('/src/components/subscription/SubscriptionCard.jsx'),
      vite.ssrLoadModule('/src/components/subscription/TransactionHistory.jsx'),
      vite.ssrLoadModule('/src/components/subscription/CheckoutSummary.jsx'),
    ])

    // 1. PlansSection displays Free and Pro options
    const plansHtml = renderToStaticMarkup(
      React.createElement(PlansSection, {
        plans: samplePlans,
        selectedBilling: 'monthly',
        simulatedCheckoutEnabled: true,
      })
    )
    assert.match(plansHtml, /Free \(ফ্রি\)/)
    assert.match(plansHtml, /Pro \(প্রো\)/)
    assert.match(plansHtml, /৳১৯৯/)

    // 2. Free account display
    const freeHtml = renderToStaticMarkup(
      React.createElement(SubscriptionCard, {
        subscriptionStatus: {
          effective_plan: 'free',
          is_pro: false,
          subscription: null,
          simulated_checkout_enabled: true,
        },
        plans: samplePlans,
      })
    )
    assert.match(freeHtml, /Free \(ফ্রি\) — সক্রিয়/)
    assert.match(freeHtml, /প্রো-তে আপগ্রেড করুন/)

    // 3. Active Pro account display
    const proHtml = renderToStaticMarkup(
      React.createElement(SubscriptionCard, {
        subscriptionStatus: {
          effective_plan: 'pro',
          is_pro: true,
          simulated_checkout_enabled: true,
          subscription: {
            id: 'sub-1',
            plan_code: 'PRO',
            billing_cycle: 'monthly',
            status: 'active',
            starts_at: '2027-01-01T10:00:00Z',
            ends_at: '2027-02-01T10:00:00Z',
            cancel_at_period_end: false,
            remaining_days: 31,
          },
        },
        plans: samplePlans,
      })
    )
    assert.match(proHtml, /প্রো \(সক্রিয়\)/)
    assert.match(proHtml, /মাসিক \(১ মাস\)/)
    assert.match(proHtml, /সাবস্ক্রিপশন বাতিল করুন/)

    // 4. Cancelled Pro account display
    const cancelledSubHtml = renderToStaticMarkup(
      React.createElement(SubscriptionCard, {
        subscriptionStatus: {
          effective_plan: 'pro',
          is_pro: true,
          simulated_checkout_enabled: true,
          subscription: {
            id: 'sub-1',
            plan_code: 'PRO',
            billing_cycle: 'yearly',
            status: 'active',
            starts_at: '2027-01-01T10:00:00Z',
            ends_at: '2028-01-01T10:00:00Z',
            cancel_at_period_end: true,
          },
        },
        plans: samplePlans,
      })
    )
    assert.match(cancelledSubHtml, /সাবস্ক্রিপশন বাতিল নির্ধারিত হয়েছে/)
    assert.match(cancelledSubHtml, /স্বয়ংক্রিয় নবায়ন ঘটবে না/)

    // 5. Expired subscription display
    const expiredHtml = renderToStaticMarkup(
      React.createElement(SubscriptionCard, {
        subscriptionStatus: {
          effective_plan: 'free',
          is_pro: false,
          simulated_checkout_enabled: true,
          subscription: {
            id: 'sub-old',
            plan_code: 'PRO',
            billing_cycle: 'monthly',
            status: 'expired',
            starts_at: '2026-11-01T10:00:00Z',
            ends_at: '2026-12-01T10:00:00Z',
            cancel_at_period_end: false,
          },
        },
        plans: samplePlans,
      })
    )
    assert.match(expiredHtml, /পূর্ববর্তী প্ল্যান: Pro \(মেয়াদোত্তীর্ণ \/ Expired\)/)
    assert.match(expiredHtml, /Free \(ফ্রি\)/)

    // 6. Checkout confirmation, cancellation, and error states
    const pendingCheckoutHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(CheckoutSummary, {
          checkout: {
            id: 'chk-1',
            transaction_reference: 'SIM-20270101-ABC',
            plan_code: 'PRO',
            billing_cycle: 'monthly',
            amount: '199.00',
            currency: 'BDT',
            status: 'pending',
            estimated_starts_at: '2027-01-01T10:00:00Z',
            estimated_ends_at: '2027-02-01T10:00:00Z',
            notice_bn: 'ডেমো চেকআউট — কোনো বাস্তব অর্থপ্রদান প্রক্রিয়া করা হবে না।',
          },
        })
      )
    )
    assert.match(pendingCheckoutHtml, /সিমুলেটেড পেমেন্ট নিশ্চিত করুন/)
    assert.match(pendingCheckoutHtml, /চেকআউট বাতিল করুন/)
    assert.match(pendingCheckoutHtml, /ডেমো চেকআউট/)

    const completedCheckoutHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(CheckoutSummary, {
          checkout: {
            id: 'chk-1',
            transaction_reference: 'SIM-20270101-ABC',
            plan_code: 'PRO',
            billing_cycle: 'monthly',
            amount: '199.00',
            currency: 'BDT',
            status: 'successful',
          },
          confirmationMessage: 'প্রো সক্রিয় হয়েছে!',
        })
      )
    )
    assert.match(completedCheckoutHtml, /প্রো সক্রিয় হয়েছে!/)
    assert.match(completedCheckoutHtml, /অ্যাকাউন্ট পেজে যান/)

    const cancelledCheckoutHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(CheckoutSummary, {
          checkout: {
            id: 'chk-2',
            transaction_reference: 'SIM-20270101-XYZ',
            plan_code: 'PRO',
            billing_cycle: 'yearly',
            amount: '1990.00',
            currency: 'BDT',
            status: 'cancelled',
          },
        })
      )
    )
    assert.match(cancelledCheckoutHtml, /চেকআউটটি বাতিল করা হয়েছে/)

    // 7. Transaction history rendering (empty & populated simulated states)
    const emptyTxHtml = renderToStaticMarkup(
      React.createElement(TransactionHistory, { transactions: [] })
    )
    assert.match(emptyTxHtml, /এখনও কোনো সিমুলেটেড সাবস্ক্রিপশন লেনদেন নেই/)

    const listTxHtml = renderToStaticMarkup(
      React.createElement(TransactionHistory, {
        transactions: [
          {
            id: 'tx-1',
            transaction_reference: 'SIM-REF-1',
            plan_code: 'PRO',
            billing_cycle: 'monthly',
            amount: '199.00',
            currency: 'BDT',
            status: 'successful',
            created_at: '2027-01-01T10:00:00Z',
          },
          {
            id: 'tx-2',
            transaction_reference: 'SIM-REF-2',
            plan_code: 'PRO',
            billing_cycle: 'yearly',
            amount: '1990.00',
            currency: 'BDT',
            status: 'expired',
            created_at: '2027-01-01T09:00:00Z',
          },
        ],
      })
    )
    assert.match(listTxHtml, /SIM-REF-1/)
    assert.match(listTxHtml, /সফল \(সিমুলেটেড\)/)
    assert.match(listTxHtml, /মেয়াদোত্তীর্ণ \(সিমুলেটেড\)/)
  } finally {
    await vite.close()
  }
})
