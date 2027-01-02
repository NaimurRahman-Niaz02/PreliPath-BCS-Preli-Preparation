import { apiClient } from './apiClient.js'

const DEFAULT_AI_TIMEOUT_MS = 65000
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

const DEFAULT_STUDY_PLAN_TIMEOUT_MS = 125000

export function generateStudyPlan(payload = {}, options = {}) {
  const {
    signal: externalSignal,
    timeoutMs = DEFAULT_STUDY_PLAN_TIMEOUT_MS,
    ...rest
  } = options
  const body = {
    duration_days: Number(payload.duration_days ?? payload.durationDays ?? 7),
    available_minutes_per_day: Number(
      payload.available_minutes_per_day ?? payload.availableMinutesPerDay ?? 90
    ),
    study_weekdays: payload.study_weekdays ?? payload.studyWeekdays ?? [0, 1, 2, 3, 4, 5, 6],
    intensity: payload.intensity || 'balanced',
    focus_subject_ids: payload.focus_subject_ids ?? payload.focusSubjectIds ?? [],
    target_exam_date: payload.target_exam_date ?? payload.targetExamDate ?? null,
    language: payload.language || 'bn',
    force_regenerate: Boolean(payload.force_regenerate ?? payload.forceRegenerate ?? false),
  }

  if (externalSignal || typeof AbortController === 'undefined') {
    return apiClient.post('/ai/study-strategies', body, {
      ...rest,
      ...(externalSignal ? { signal: externalSignal } : {}),
    })
  }

  const controller = new AbortController()
  const timerId = setTimeout(() => controller.abort(), timeoutMs)

  return apiClient
    .post('/ai/study-strategies', body, {
      ...rest,
      signal: controller.signal,
    })
    .finally(() => {
      clearTimeout(timerId)
    })
}

export function getCurrentStudyPlan(options = {}) {
  return apiClient.get('/ai/study-strategies/current', options)
}

export function getStudyPlanById(planId, options = {}) {
  return apiClient.get(`/ai/study-strategies/${encodeURIComponent(planId)}`, options)
}

export function updateStudyPlanTaskStatus(planId, taskId, status, options = {}) {
  return apiClient.patch(
    `/ai/study-strategies/${encodeURIComponent(planId)}/tasks/${encodeURIComponent(taskId)}`,
    { status },
    options
  )
}

export function getStudyPlanHistory({ limit = 20, offset = 0 } = {}, options = {}) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  })
  return apiClient.get(`/ai/study-strategies/history?${params.toString()}`, options)
}
