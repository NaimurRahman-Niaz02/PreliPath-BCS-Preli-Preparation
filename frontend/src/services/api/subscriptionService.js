import { apiClient } from './apiClient.js'

let cachedSubscriptionEntry = null
const cacheListeners = new Set()

function notifyCacheListeners() {
  cacheListeners.forEach((listener) => {
    try {
      listener(cachedSubscriptionEntry)
    } catch {
      // Ignore listener errors
    }
  })
}

export function getCachedMySubscription(userId = null) {
  if (!cachedSubscriptionEntry) return null
  const normalizedUserId = userId ?? null
  if (cachedSubscriptionEntry.userId !== normalizedUserId) {
    return null
  }
  return cachedSubscriptionEntry.data
}

export function clearCachedMySubscription() {
  cachedSubscriptionEntry = null
  notifyCacheListeners()
}

export function subscribeMySubscriptionCache(listener) {
  cacheListeners.add(listener)
  return () => {
    cacheListeners.delete(listener)
  }
}

export function getSubscriptionPlans() {
  return apiClient.get('/subscriptions/plans', { skipAuth: true })
}

export async function getMySubscription({ cacheUserId = undefined } = {}) {
  const data = await apiClient.get('/subscriptions/me')
  if (cacheUserId !== undefined) {
    cachedSubscriptionEntry = {
      userId: cacheUserId ?? null,
      data,
    }
    notifyCacheListeners()
  } else if (cachedSubscriptionEntry) {
    cachedSubscriptionEntry = {
      userId: cachedSubscriptionEntry.userId,
      data,
    }
    notifyCacheListeners()
  }
  return data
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

export async function confirmCheckout(checkoutId) {
  const data = await apiClient.post(`/subscriptions/checkout/${checkoutId}/confirm`, {})
  clearCachedMySubscription()
  return data
}

export function cancelCheckout(checkoutId) {
  return apiClient.post(`/subscriptions/checkout/${checkoutId}/cancel`, {})
}

export async function cancelMySubscription() {
  const data = await apiClient.post('/subscriptions/me/cancel', {})
  clearCachedMySubscription()
  return data
}
