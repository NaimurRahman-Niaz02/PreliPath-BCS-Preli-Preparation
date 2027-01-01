import { apiClient } from './apiClient.js'

export function getMistakeVaultOverview() {
  return apiClient.get('/mistake-vault/overview')
}

export function getMistakeVaultSubjects() {
  return apiClient.get('/mistake-vault/subjects')
}

export function getMistakeVaultItems({
  status = 'active',
  q = '',
  subjectId = '',
  topicId = '',
  sort = 'recently_attempted',
  page = 1,
  pageSize = 10,
} = {}) {
  const params = new URLSearchParams()
  params.set('status', status)
  if (q && q.trim()) params.set('q', q.trim())
  if (subjectId) params.set('subject_id', subjectId)
  if (topicId) params.set('topic_id', topicId)
  params.set('sort', sort)
  params.set('page', String(page))
  params.set('page_size', String(pageSize))
  return apiClient.get(`/mistake-vault/items?${params.toString()}`)
}

export function getMistakeVaultItemDetail(
  itemId,
  {
    includeQueue = false,
    q = '',
    subjectId = '',
    topicId = '',
    sort = 'recently_attempted',
  } = {}
) {
  const params = new URLSearchParams()
  if (includeQueue) {
    params.set('include_queue', 'true')
    if (q && q.trim()) params.set('q', q.trim())
    if (subjectId) params.set('subject_id', subjectId)
    if (topicId) params.set('topic_id', topicId)
    if (sort) params.set('sort', sort)
  }
  const qs = params.toString()
  return apiClient.get(
    `/mistake-vault/items/${encodeURIComponent(itemId)}${qs ? `?${qs}` : ''}`
  )
}

export function submitMistakeVaultReview(
  itemId,
  { selectedAnswer = null, idempotencyKey = null } = {}
) {
  const headers = {}
  if (idempotencyKey) {
    headers['X-Idempotency-Key'] = idempotencyKey
  }
  return apiClient.post(
    `/mistake-vault/items/${encodeURIComponent(itemId)}/reviews`,
    {
      selected_answer: selectedAnswer ?? null,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    },
    { headers }
  )
}

export function getMistakeVaultReviews(itemId, { page = 1, pageSize = 20 } = {}) {
  const params = new URLSearchParams()
  params.set('page', String(page))
  params.set('page_size', String(pageSize))
  return apiClient.get(
    `/mistake-vault/items/${encodeURIComponent(itemId)}/reviews?${params.toString()}`
  )
}

export function updateMistakeVaultStatus(itemId, status) {
  return apiClient.patch(
    `/mistake-vault/items/${encodeURIComponent(itemId)}/status`,
    { status }
  )
}
