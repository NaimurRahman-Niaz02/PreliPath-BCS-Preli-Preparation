import { toBanglaDigits } from './practiceFormat.js'

export const ANALYSIS_PERIOD_OPTIONS = [
  { key: 'last_7_days', label: 'গত ৭ দিন' },
  { key: 'last_30_days', label: 'গত ৩০ দিন' },
  { key: 'last_90_days', label: 'গত ৯০ দিন' },
  { key: 'all_time', label: 'সব সময়' },
]

export const CLASSIFICATION_META = {
  weak: {
    label: 'দুর্বল',
    badgeClass: 'border-app-error/35 bg-red-50 text-app-error',
  },
  moderate: {
    label: 'মাঝারি',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  strong: {
    label: 'শক্তিশালী',
    badgeClass: 'border-brand-sage/45 bg-emerald-50 text-brand-forest',
  },
  insufficient_data: {
    label: 'পর্যাপ্ত তথ্য নেই',
    badgeClass: 'border-app-border bg-app-bg text-app-muted',
  },
}

export const TREND_META = {
  improving: {
    label: 'উন্নতি হচ্ছে',
    badgeClass: 'text-brand-forest',
  },
  declining: {
    label: 'অবনতি হয়েছে',
    badgeClass: 'text-app-error',
  },
  stable: {
    label: 'স্থিতিশীল',
    badgeClass: 'text-app-text',
  },
  insufficient_history: {
    label: 'পর্যাপ্ত ইতিহাস নেই',
    badgeClass: 'text-app-muted',
  },
}

export const PATTERN_TYPE_LABELS = {
  repeated_wrong: 'বারবার ভুল হচ্ছে',
  repeated_skipped: 'প্রশ্নের উত্তর না দিয়ে ছেড়ে দিচ্ছ',
  unmastered: 'কিছু ভুল এখনো আয়ত্তে আসেনি',
  improving: 'ধারাবাহিক অনুশীলনে উন্নতি হয়েছে',
  mastered: 'ভুলের প্রশ্ন আয়ত্তে এসেছে',
}

export const PRIORITY_META = {
  high: {
    label: 'উচ্চ অগ্রাধিকার',
    badgeClass: 'border-app-error/30 bg-red-50 text-app-error',
  },
  medium: {
    label: 'মাঝারি অগ্রাধিকার',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  low: {
    label: 'সাধারণ অগ্রাধিকার',
    badgeClass: 'border-brand-sage/35 bg-brand-cream/60 text-brand-forest',
  },
}

export function formatPercentBn(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—'
  }
  const fixed = Number(value).toFixed(1).replace(/\.0$/, '')
  return `${toBanglaDigits(fixed)}%`
}

export function formatDeltaPointsBn(deltaPp) {
  if (deltaPp === null || deltaPp === undefined || Number.isNaN(Number(deltaPp))) {
    return null
  }
  const num = Number(deltaPp)
  const sign = num > 0 ? '+' : num < 0 ? '−' : ''
  const absFixed = Math.abs(num).toFixed(1).replace(/\.0$/, '')
  return `${sign}${toBanglaDigits(absFixed)} পয়েন্ট`
}

export function formatAnalysisDateBn(isoTimestamp) {
  if (!isoTimestamp) return '—'
  try {
    const dt = new Date(isoTimestamp)
    if (Number.isNaN(dt.getTime())) return '—'
    return new Intl.DateTimeFormat('bn-BD', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(dt)
  } catch {
    return '—'
  }
}

export function buildPracticeSubjectUrl(subjectSlug) {
  if (subjectSlug && String(subjectSlug).trim()) {
    return `/practice/subject/${encodeURIComponent(String(subjectSlug).trim())}`
  }
  return '/practice'
}

export function buildMistakeVaultFilterUrl({ subjectId = null, topicId = null } = {}) {
  const params = new URLSearchParams({ status: 'active' })
  if (subjectId) params.set('subject_id', String(subjectId))
  if (topicId) params.set('topic_id', String(topicId))
  return `/mistake-vault?${params.toString()}`
}

export function deriveDashboardWeaknessSummary(latestData) {
  const stats = latestData?.statistics || null
  const subjects = Array.isArray(stats?.subjects) ? stats.subjects : []
  const analysisSubjects = Array.isArray(latestData?.analysis?.subject_analyses)
    ? latestData.analysis.subject_analyses
    : []

  const weakFromAnalysis = analysisSubjects.filter((s) => s.classification === 'weak')
  const weakFromStats = subjects.filter((s) => s.classification === 'weak')

  const weakSubjectIds =
    weakFromAnalysis.length > 0
      ? weakFromAnalysis.map((s) => s.subject_id)
      : weakFromStats.map((s) => s.subject_id)

  const subjectById = new Map(subjects.map((s) => [s.subject_id, s]))
  const primaryFocusSubject =
    (weakSubjectIds.length > 0 && subjectById.get(weakSubjectIds[0])) ||
    subjects[0] ||
    null

  return {
    hasSavedAnalysis: Boolean(latestData?.has_saved_analysis && latestData?.analysis),
    hasExamData: Boolean((stats?.total_exams || 0) > 0),
    totalExams: Number(stats?.total_exams || 0),
    accuracy: stats?.accuracy ?? null,
    coverage: stats?.coverage ?? null,
    weakCount: weakSubjectIds.length,
    topFocusName: primaryFocusSubject?.subject_name || null,
    isStale: Boolean(latestData?.is_stale),
  }
}
