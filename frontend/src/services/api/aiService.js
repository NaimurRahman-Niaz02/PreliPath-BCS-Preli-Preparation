import { apiClient } from './apiClient.js'

const DEFAULT_AI_TIMEOUT_MS = 35000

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
