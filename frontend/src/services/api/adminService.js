import { apiClient } from './apiClient.js'

function buildQuery(params = {}) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  })
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

// Overview
export function getAdminOverview(params = {}) {
  return apiClient.get(`/admin/overview${buildQuery(params)}`)
}

// Users & Sessions
export function getAdminUsers(params = {}) {
  return apiClient.get(`/admin/users${buildQuery(params)}`)
}

export function getAdminUserDetails(userId) {
  return apiClient.get(`/admin/users/${encodeURIComponent(userId)}`)
}

export function updateAdminUserStatus(userId, payload) {
  return apiClient.patch(`/admin/users/${encodeURIComponent(userId)}/status`, payload)
}

export function updateAdminUserRole(userId, payload) {
  return apiClient.patch(`/admin/users/${encodeURIComponent(userId)}/role`, payload)
}

export function revokeAdminUserSession(userId, sessionId) {
  return apiClient.post(
    `/admin/users/${encodeURIComponent(userId)}/sessions/${encodeURIComponent(sessionId)}/revoke`,
    {}
  )
}

// Question Bank
export function getAdminQuestionBankOverview() {
  return apiClient.get('/admin/question-bank/overview')
}

export function getAdminSubjects(params = {}) {
  return apiClient.get(`/admin/question-bank/subjects${buildQuery(params)}`)
}

export function createAdminSubject(payload) {
  return apiClient.post('/admin/question-bank/subjects', payload)
}

export function updateAdminSubject(subjectId, payload) {
  return apiClient.patch(`/admin/question-bank/subjects/${encodeURIComponent(subjectId)}`, payload)
}

export function getAdminTopics(params = {}) {
  return apiClient.get(`/admin/question-bank/topics${buildQuery(params)}`)
}

export function createAdminTopic(payload) {
  return apiClient.post('/admin/question-bank/topics', payload)
}

export function updateAdminTopic(topicId, payload) {
  return apiClient.patch(`/admin/question-bank/topics/${encodeURIComponent(topicId)}`, payload)
}

export function getAdminQuestions(params = {}) {
  return apiClient.get(`/admin/question-bank/questions${buildQuery(params)}`)
}

export function getAdminQuestionDetail(questionId) {
  return apiClient.get(`/admin/question-bank/questions/${encodeURIComponent(questionId)}`)
}

export function createAdminQuestion(payload) {
  return apiClient.post('/admin/question-bank/questions', payload)
}

export function updateAdminQuestion(questionId, payload) {
  return apiClient.patch(`/admin/question-bank/questions/${encodeURIComponent(questionId)}`, payload)
}

export function getAdminImportBatches(params = {}) {
  return apiClient.get(`/admin/question-bank/imports${buildQuery(params)}`)
}

export function previewAdminCsvImport(formData) {
  return apiClient.post('/admin/question-bank/imports/preview', formData)
}

export function commitAdminCsvImport(formData) {
  return apiClient.post('/admin/question-bank/imports', formData)
}

// Exams
export function getAdminExams(params = {}) {
  return apiClient.get(`/admin/exams${buildQuery(params)}`)
}

export function getAdminExamDetail(examId, params = {}) {
  return apiClient.get(`/admin/exams/${encodeURIComponent(examId)}${buildQuery(params)}`)
}

export function createAdminExam(payload) {
  return apiClient.post('/admin/exams', payload)
}

export function updateAdminExam(examId, payload) {
  return apiClient.patch(`/admin/exams/${encodeURIComponent(examId)}`, payload)
}

export function prepareAdminExamPaper(examId, payload = {}) {
  return apiClient.post(`/admin/exams/${encodeURIComponent(examId)}/paper/prepare`, payload)
}

export function updateAdminExamPaperQuestions(examId, payload) {
  return apiClient.put(`/admin/exams/${encodeURIComponent(examId)}/paper/questions`, payload)
}

// Subscriptions, Simulated Transactions & Entitlements
export function getAdminSubscriptions(params = {}) {
  return apiClient.get(`/admin/subscriptions${buildQuery(params)}`)
}

export function getAdminTransactions(params = {}) {
  return apiClient.get(`/admin/transactions${buildQuery(params)}`)
}

export function getAdminEntitlements() {
  return apiClient.get('/admin/entitlements')
}

export function updateAdminEntitlement(entitlementId, payload) {
  return apiClient.patch(`/admin/entitlements/${encodeURIComponent(entitlementId)}`, payload)
}

// AI Usage
export function getAdminAIUsageOverview(params = {}) {
  return apiClient.get(`/admin/ai-usage/overview${buildQuery(params)}`)
}

export function getAdminAIInteractions(params = {}) {
  return apiClient.get(`/admin/ai-usage/interactions${buildQuery(params)}`)
}

// Settings & Audit Logs
export function getAdminSettings() {
  return apiClient.get('/admin/settings')
}

export function updateAdminSetting(settingKey, settingValue) {
  return apiClient.patch(`/admin/settings/${encodeURIComponent(settingKey)}`, {
    setting_value: settingValue,
  })
}

export function getAdminAuditLogs(params = {}) {
  return apiClient.get(`/admin/audit-logs${buildQuery(params)}`)
}
