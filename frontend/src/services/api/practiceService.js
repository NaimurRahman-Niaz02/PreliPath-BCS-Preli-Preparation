import { apiClient } from './apiClient.js'

export function getPracticeOverview() {
  return apiClient.get('/practice/overview', { skipAuth: true })
}

export function getPracticeSubjects() {
  return apiClient.get('/practice/subjects', { skipAuth: true })
}

export function getSubjectQuestions(
  subjectIdentifier,
  { page = 1, pageSize = 10, questionNumber = null } = {}
) {
  const params = new URLSearchParams()
  if (questionNumber !== null && questionNumber !== undefined && questionNumber !== '') {
    params.set('question_number', String(questionNumber))
  } else {
    params.set('page', String(page))
  }
  params.set('page_size', String(pageSize))

  return apiClient.get(
    `/practice/subjects/${encodeURIComponent(subjectIdentifier)}/questions?${params.toString()}`,
    { skipAuth: true }
  )
}

export function checkPracticeQuestion(
  questionId,
  { selectedOption, subjectIdentifier = null }
) {
  const payload = {
    selected_option: selectedOption,
  }
  if (subjectIdentifier) {
    payload.subject_identifier = subjectIdentifier
  }
  return apiClient.post(
    `/practice/questions/${encodeURIComponent(questionId)}/check`,
    payload,
    { skipAuth: true }
  )
}

export function revealPracticeQuestionAnswer(
  questionId,
  { subjectIdentifier = null } = {}
) {
  const params = new URLSearchParams()
  if (subjectIdentifier) {
    params.set('subject_identifier', subjectIdentifier)
  }
  const qs = params.toString()
  return apiClient.get(
    `/practice/questions/${encodeURIComponent(questionId)}/answer${qs ? `?${qs}` : ''}`,
    { skipAuth: true }
  )
}
