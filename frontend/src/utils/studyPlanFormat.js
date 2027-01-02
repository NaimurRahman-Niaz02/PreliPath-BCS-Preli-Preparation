import { toBanglaDigits } from './practiceFormat.js'

export const STUDY_DURATION_OPTIONS = [
  { value: 7, label: '৭ দিন' },
  { value: 14, label: '১৪ দিন' },
  { value: 30, label: '৩০ দিন' },
]

export const STUDY_INTENSITY_OPTIONS = [
  {
    value: 'relaxed',
    label: 'সহজ (Relaxed)',
    description: 'হালকা গতিতে প্রতিদিন নির্দিষ্ট কিছু টপিক ও রিভিশন',
  },
  {
    value: 'balanced',
    label: 'সুষম (Balanced)',
    description: 'নতুন টপিক, অনুশীলন, ভুল সংশোধন ও পরীক্ষার ভারসাম্য',
  },
  {
    value: 'intensive',
    label: 'নিবিড় (Intensive)',
    description: 'বেশি অনুশীলন, দ্রুত রিভিশন ও নিয়মিত পরীক্ষার প্রস্তুতি',
  },
]

// Matches Python date.weekday() convention: 0 = Monday .. 6 = Sunday.
export const WEEKDAY_OPTIONS = [
  { value: 5, shortLabel: 'শনি', fullLabel: 'শনিবার' },
  { value: 6, shortLabel: 'রবি', fullLabel: 'রবিবার' },
  { value: 0, shortLabel: 'সোম', fullLabel: 'সোমবার' },
  { value: 1, shortLabel: 'মঙ্গল', fullLabel: 'মঙ্গলবার' },
  { value: 2, shortLabel: 'বুধ', fullLabel: 'বুধবার' },
  { value: 3, shortLabel: 'বৃহঃ', fullLabel: 'বৃহস্পতিবার' },
  { value: 4, shortLabel: 'শুক্র', fullLabel: 'শুক্রবার' },
]

export const ACTIVITY_TYPE_META = {
  topic_revision: {
    label: 'টপিক রিভিশন',
    badgeClass: 'border-brand-sage/45 bg-emerald-50 text-brand-forest',
  },
  anushilon_practice: {
    label: 'অনুশীলন',
    badgeClass: 'border-brand-forest/30 bg-teal-50 text-brand-forest',
  },
  mistake_vault_review: {
    label: 'ভুলের খাতা',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  quick_commute_exam: {
    label: 'কুইক কমিউট পরীক্ষা',
    badgeClass: 'border-brand-maroon/30 bg-rose-50 text-brand-maroon',
  },
  full_mock_exam: {
    label: 'পূর্ণাঙ্গ মক পরীক্ষা',
    badgeClass: 'border-brand-maroon/40 bg-brand-maroon/10 text-brand-maroon',
  },
  weekly_revision: {
    label: 'সাপ্তাহিক পুনরালোচনা',
    badgeClass: 'border-brand-sage/50 bg-brand-cream/70 text-brand-forest',
  },
}

export const TASK_STATUS_META = {
  pending: {
    label: 'বাকি আছে',
    badgeClass: 'border-app-border bg-app-bg text-app-text-secondary',
  },
  completed: {
    label: 'সম্পন্ন',
    badgeClass: 'border-brand-sage/50 bg-emerald-50 text-brand-forest',
  },
  skipped: {
    label: 'এড়িয়ে যাওয়া',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
  },
}

export const PLAN_STATUS_META = {
  active: {
    label: 'চলমান',
    badgeClass: 'border-brand-sage/45 bg-emerald-50 text-brand-forest',
  },
  completed: {
    label: 'সম্পন্ন',
    badgeClass: 'border-brand-forest/40 bg-brand-cream/70 text-brand-forest',
  },
  archived: {
    label: 'সংরক্ষিত',
    badgeClass: 'border-app-border bg-app-bg text-app-muted',
  },
}

export function formatMinutesBn(minutes) {
  const num = Number(minutes)
  if (!Number.isFinite(num) || num <= 0) return '—'
  const hours = Math.floor(num / 60)
  const mins = num % 60
  if (hours > 0 && mins > 0) {
    return `${toBanglaDigits(hours)} ঘণ্টা ${toBanglaDigits(mins)} মিনিট`
  }
  if (hours > 0) {
    return `${toBanglaDigits(hours)} ঘণ্টা`
  }
  return `${toBanglaDigits(mins)} মিনিট`
}

export function formatStudyDateBn(isoDate) {
  if (!isoDate) return '—'
  try {
    const dt = new Date(`${isoDate}T00:00:00`)
    if (Number.isNaN(dt.getTime())) return isoDate
    return new Intl.DateTimeFormat('bn-BD', {
      day: 'numeric',
      month: 'short',
    }).format(dt)
  } catch {
    return isoDate
  }
}

export function formatWeekdayFromIsoDateBn(isoDate) {
  if (!isoDate) return ''
  try {
    const dt = new Date(`${isoDate}T00:00:00`)
    if (Number.isNaN(dt.getTime())) return ''
    return new Intl.DateTimeFormat('bn-BD', { weekday: 'short' }).format(dt)
  } catch {
    return ''
  }
}

export function buildStudyTaskActionLink(task) {
  if (!task || !task.activity_type) return null

  switch (task.activity_type) {
    case 'anushilon_practice':
    case 'topic_revision':
    case 'weekly_revision':
      return {
        to: task.subject_slug
          ? `/practice/subject/${encodeURIComponent(task.subject_slug)}`
          : '/practice',
        label: 'অনুশীলনে যান',
      }
    case 'mistake_vault_review': {
      const params = new URLSearchParams({ status: 'active' })
      if (task.subject_id) {
        params.set('subject_id', task.subject_id)
      }
      return {
        to: `/mistake-vault?${params.toString()}`,
        label: 'ভুলের খাতায় যান',
      }
    }
    case 'quick_commute_exam':
      return {
        to: task.exam_slug
          ? `/exams/${encodeURIComponent(task.exam_slug)}`
          : '/exams/daily-quick-commute',
        label: 'পরীক্ষায় যান',
      }
    case 'full_mock_exam':
      return {
        to: task.exam_slug
          ? `/exams/${encodeURIComponent(task.exam_slug)}`
          : '/exams',
        label: 'মক পরীক্ষায় যান',
      }
    default:
      return null
  }
}

export function groupTasksByDay(tasks = []) {
  const dayMap = new Map()
  for (const task of tasks) {
    const key = task.day_number
    if (!dayMap.has(key)) {
      dayMap.set(key, {
        day_number: task.day_number,
        task_date: task.task_date,
        total_minutes: 0,
        completed_count: 0,
        tasks: [],
      })
    }
    const bucket = dayMap.get(key)
    bucket.tasks.push(task)
    bucket.total_minutes += Number(task.estimated_minutes || 0)
    if (task.status === 'completed') {
      bucket.completed_count += 1
    }
  }
  return Array.from(dayMap.values()).sort((a, b) => a.day_number - b.day_number)
}

export function groupDaysIntoWeeks(days = []) {
  const weekMap = new Map()
  for (const day of days) {
    const weekNumber = Math.floor((day.day_number - 1) / 7) + 1
    if (!weekMap.has(weekNumber)) {
      weekMap.set(weekNumber, {
        weekNumber,
        days: [],
      })
    }
    weekMap.get(weekNumber).days.push(day)
  }
  return Array.from(weekMap.values()).sort((a, b) => a.weekNumber - b.weekNumber)
}

export function deriveDashboardStudyPlanSummary(planResponse) {
  const plan = planResponse?.plan || null
  if (!plan) {
    return {
      hasPlan: false,
      planStatus: null,
      title: null,
      planType: null,
      completionPercentage: 0,
      completedTasks: 0,
      totalTasks: 0,
      nextTask: null,
    }
  }
  const progress = plan.progress || {}
  const nextTask = (plan.tasks || []).find((t) => t.status === 'pending') || null
  return {
    hasPlan: true,
    planStatus: plan.status,
    title: plan.title,
    planType: plan.plan_type,
    completionPercentage: Number(progress.completion_percentage || 0),
    completedTasks: Number(progress.completed_tasks || 0),
    totalTasks: Number(progress.total_tasks || 0),
    nextTask,
  }
}
