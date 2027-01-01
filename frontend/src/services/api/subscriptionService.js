import { apiClient } from './apiClient.js'

export function getSubscriptionPlans() {
  return apiClient.get('/subscriptions/plans', { skipAuth: true })
}

export function getMySubscription() {
  return apiClient.get('/subscriptions/me')
}

export function getMyTransactions() {
  return apiClient.get('/subscriptions/me/transactions')
}

export function createCheckout({ planCode = 'PRO', billingCycle }) {
  return apiClient.post('/subscriptions/checkout', {
    plan_code: planCode,
    billing_cycle: billingCycle,
  })
}

export function getCheckoutSession(checkoutId) {
  return apiClient.get(`/subscriptions/checkout/${checkoutId}`)
}

export function confirmCheckout(checkoutId) {
  return apiClient.post(`/subscriptions/checkout/${checkoutId}/confirm`, {})
}

export function cancelCheckout(checkoutId) {
  return apiClient.post(`/subscriptions/checkout/${checkoutId}/cancel`, {})
}

export function cancelMySubscription() {
  return apiClient.post('/subscriptions/me/cancel', {})
}
