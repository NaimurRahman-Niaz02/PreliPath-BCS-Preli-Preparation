import { apiClient } from './apiClient.js'

const DEFAULT_AI_TIMEOUT_MS = 35000
const DEFAULT_WEAKNESS_TIMEOUT_MS = 95000

export function generateQuestionExplanation(payload, options = {}) {
  const { signal: externalSignal, timeoutMs = DEFAULT_AI_TIMEOUT_MS, ...rest } = options

  if (externalSignal || typeof AbortController === 'undefined') {
    return apiClient.post('/ai/explanations', payload, {
      ...rest,
      ...(externalSignal ? { signal: externalSignal } : {}),
    })
  }

  const controller = new AbortController()
  const timerId = setTimeout(() => controller.abort(), timeoutMs)

  return apiClient
    .post('/ai/explanations', payload, {
      ...rest,
      signal: controller.signal,
    })
    .finally(() => {
      clearTimeout(timerId)
    })
}

export function generateWeaknessAnalysis(payload = {}, options = {}) {
  const {
    signal: externalSignal,
    timeoutMs = DEFAULT_WEAKNESS_TIMEOUT_MS,
    ...rest
  } = options
  const body = {
    period: payload.period || 'last_30_days',
    language: payload.language || 'bn',
    force_refresh: Boolean(payload.force_refresh ?? payload.forceRefresh ?? false),
  }

  if (externalSignal || typeof AbortController === 'undefined') {
    return apiClient.post('/ai/weakness-analysis', body, {
      ...rest,
      ...(externalSignal ? { signal: externalSignal } : {}),
    })
  }

  const controller = new AbortController()
  const timerId = setTimeout(() => controller.abort(), timeoutMs)

  return apiClient
    .post('/ai/weakness-analysis', body, {
      ...rest,
      signal: controller.signal,
    })
    .finally(() => {
      clearTimeout(timerId)
    })
}

export function getLatestWeaknessAnalysis(period = 'last_30_days', options = {}) {
  const params = new URLSearchParams({ period: period || 'last_30_days' })
  return apiClient.get(`/ai/weakness-analysis/latest?${params.toString()}`, options)
}
