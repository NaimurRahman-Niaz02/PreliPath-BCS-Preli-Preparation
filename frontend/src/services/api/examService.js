import { apiClient } from './apiClient.js'

export function getExamOverview() {
  return apiClient.get('/exams/overview', { skipAuth: true })
}

export function getUpcomingExams({ q = '', page = 1, pageSize = 10 } = {}) {
  const params = new URLSearchParams()
  if (q && q.trim()) params.set('q', q.trim())
  params.set('page', String(page))
  params.set('page_size', String(pageSize))
  return apiClient.get(`/exams/upcoming?${params.toString()}`, { skipAuth: true })
}

export function getPastExams({ q = '', page = 1, pageSize = 10 } = {}) {
  const params = new URLSearchParams()
  if (q && q.trim()) params.set('q', q.trim())
  params.set('page', String(page))
  params.set('page_size', String(pageSize))
  return apiClient.get(`/exams/past?${params.toString()}`, { skipAuth: true })
}

export function searchExams({ q = '', upcomingLimit = 6, pastLimit = 6 } = {}) {
  const params = new URLSearchParams()
  if (q && q.trim()) params.set('q', q.trim())
  params.set('upcoming_limit', String(upcomingLimit))
  params.set('past_limit', String(pastLimit))
  return apiClient.get(`/exams/search?${params.toString()}`, { skipAuth: true })
}

export function getExamDetails(examSlug, { date = null } = {}) {
  const params = new URLSearchParams()
  if (date && String(date).trim()) {
    params.set('date', String(date).trim())
  }
  const qs = params.toString()
  return apiClient.get(`/exams/${encodeURIComponent(examSlug)}${qs ? `?${qs}` : ''}`)
}

export function getExamScheduleOccurrence(examSlug, { date = null } = {}) {
  const params = new URLSearchParams()
  if (date && String(date).trim()) {
    params.set('date', String(date).trim())
  }
  const qs = params.toString()
  return apiClient.get(
    `/exams/${encodeURIComponent(examSlug)}/schedule${qs ? `?${qs}` : ''}`,
    { skipAuth: true }
  )
}

export function startOrResumeExamAttempt(examSlugOrId, { occurrenceDate = null } = {}) {
  const body = {}
  if (occurrenceDate) {
    body.occurrence_date = occurrenceDate
  }
  return apiClient.post(`/exams/${encodeURIComponent(examSlugOrId)}/attempts`, body)
}

export function getExamAttempt(attemptId) {
  return apiClient.get(`/exam-attempts/${encodeURIComponent(attemptId)}`)
}

export function getExamAttemptQuestions(attemptId, { page = 1, pageSize = 10 } = {}) {
  const params = new URLSearchParams()
  params.set('page', String(page))
  params.set('page_size', String(pageSize))
  return apiClient.get(
    `/exam-attempts/${encodeURIComponent(attemptId)}/questions?${params.toString()}`
  )
}

export function saveAttemptAnswer(attemptId, attemptQuestionId, selectedAnswer) {
  return apiClient.put(
    `/exam-attempts/${encodeURIComponent(attemptId)}/questions/${encodeURIComponent(
      attemptQuestionId
    )}/answer`,
    { selected_answer: selectedAnswer ?? null }
  )
}

export function toggleAttemptReview(attemptId, attemptQuestionId, markedForReview) {
  return apiClient.patch(
    `/exam-attempts/${encodeURIComponent(attemptId)}/questions/${encodeURIComponent(
      attemptQuestionId
    )}/review`,
    { marked_for_review: Boolean(markedForReview) }
  )
}

export function submitExamAttempt(attemptId) {
  return apiClient.post(`/exam-attempts/${encodeURIComponent(attemptId)}/submit`, {})
}

export function getExamAttemptResult(attemptId) {
  return apiClient.get(`/exam-attempts/${encodeURIComponent(attemptId)}/result`)
}

export function getExamHistory({ page = 1, pageSize = 10 } = {}) {
  const params = new URLSearchParams()
  params.set('page', String(page))
  params.set('page_size', String(pageSize))
  return apiClient.get(`/exams/history?${params.toString()}`)
}
