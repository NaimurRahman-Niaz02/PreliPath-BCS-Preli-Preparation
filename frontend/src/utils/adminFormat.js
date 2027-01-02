import { toBanglaDigits } from './practiceFormat.js'

export const ADMIN_NAV_GROUPS = [
  {
    title: 'মূল প্যানেল',
    items: [
      { to: '/admin', label: 'সারসংক্ষেপ', iconName: 'LayoutDashboard', end: true },
    ],
  },
  {
    title: 'ব্যবহারকারী ও অর্থ',
    items: [
      { to: '/admin/users', label: 'ব্যবহারকারী', iconName: 'Users', end: false },
      {
        to: '/admin/subscriptions',
        label: 'সাবস্ক্রিপশন ও লেনদেন',
        iconName: 'CreditCard',
        end: false,
      },
    ],
  },
  {
    title: 'প্রশ্নব্যাংক ও পরীক্ষা',
    items: [
      {
        to: '/admin/question-bank',
        label: 'প্রশ্নব্যাংক সারসংক্ষেপ',
        iconName: 'Database',
        end: true,
      },
      {
        to: '/admin/question-bank/subjects',
        label: 'বিষয়সমূহ',
        iconName: 'FolderKanban',
        end: false,
      },
      {
        to: '/admin/question-bank/topics',
        label: 'টপিকসমূহ',
        iconName: 'Tags',
        end: false,
      },
      {
        to: '/admin/question-bank/questions',
        label: 'প্রশ্ন তালিকা',
        iconName: 'FileQuestion',
        end: false,
      },
      {
        to: '/admin/question-bank/imports',
        label: 'CSV ইমপোর্ট',
        iconName: 'UploadCloud',
        end: false,
      },
      {
        to: '/admin/exams',
        label: 'পরীক্ষা ব্যবস্থাপনা',
        iconName: 'ClipboardList',
        end: false,
      },
    ],
  },
  {
    title: 'AI ও সিস্টেম',
    items: [
      {
        to: '/admin/ai-usage',
        label: 'AI ব্যবহার',
        iconName: 'Sparkles',
        end: false,
      },
      {
        to: '/admin/settings',
        label: 'সেটিংস',
        iconName: 'Settings',
        end: false,
      },
      {
        to: '/admin/audit-logs',
        label: 'অডিট লগ',
        iconName: 'History',
        end: false,
      },
    ],
  },
]

const SEGMENT_LABELS = {
  admin: 'অ্যাডমিন',
  users: 'ব্যবহারকারী',
  'question-bank': 'প্রশ্নব্যাংক',
  subjects: 'বিষয়সমূহ',
  topics: 'টপিকসমূহ',
  questions: 'প্রশ্ন তালিকা',
  imports: 'CSV ইমপোর্ট',
  exams: 'পরীক্ষা ব্যবস্থাপনা',
  subscriptions: 'সাবস্ক্রিপশন ও লেনদেন',
  'ai-usage': 'AI ব্যবহার',
  settings: 'সেটিংস',
  'audit-logs': 'অডিট লগ',
}

export function buildAdminBreadcrumbs(pathname = '/admin') {
  const clean = pathname.replace(/\/+$/, '') || '/admin'
  const parts = clean.split('/').filter(Boolean)
  const crumbs = [{ label: 'অ্যাডমিন প্যানেল', to: '/admin' }]

  if (parts.length <= 1) {
    crumbs.push({ label: 'সারসংক্ষেপ', to: null })
    return crumbs
  }

  let acc = ''
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]
    acc += `/${part}`
    if (i === 0 && part === 'admin') continue
    const isLast = i === parts.length - 1
    const label =
      SEGMENT_LABELS[part] ||
      (parts[i - 1] === 'users'
        ? 'ব্যবহারকারীর বিস্তারিত'
        : parts[i - 1] === 'exams'
          ? 'পরীক্ষার বিবরণ ও প্রশ্নপত্র'
          : part)
    crumbs.push({
      label,
      to: isLast ? null : acc,
    })
  }
  return crumbs
}

export function formatAdminNumber(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return '—'
  return toBanglaDigits(num.toLocaleString('en-US'))
}

export function formatAdminDateTimeBn(isoValue) {
  if (!isoValue) return '—'
  try {
    const dt = new Date(isoValue)
    if (Number.isNaN(dt.getTime())) return '—'
    return new Intl.DateTimeFormat('bn-BD', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Dhaka',
    }).format(dt)
  } catch {
    return String(isoValue)
  }
}

export function formatAdminShortDateBn(isoDate) {
  if (!isoDate) return '—'
  try {
    const dt = new Date(isoDate.includes('T') ? isoDate : `${isoDate}T00:00:00`)
    if (Number.isNaN(dt.getTime())) return isoDate
    return new Intl.DateTimeFormat('bn-BD', {
      day: 'numeric',
      month: 'short',
      timeZone: 'Asia/Dhaka',
    }).format(dt)
  } catch {
    return isoDate
  }
}

export function formatMoneyBdt(amount, currency = 'BDT') {
  const num = Number(amount)
  if (!Number.isFinite(num)) return '—'
  return `${toBanglaDigits(num)} ${currency === 'BDT' ? '৳' : currency}`
}

export const ADMIN_STATUS_META = {
  active: {
    label: 'সক্রিয়',
    badgeClass: 'border-brand-sage/45 bg-emerald-50 text-brand-forest',
  },
  inactive: {
    label: 'নিষ্ক্রিয়',
    badgeClass: 'border-app-error/30 bg-red-50 text-app-error',
  },
  published: {
    label: 'প্রকাশিত',
    badgeClass: 'border-brand-sage/45 bg-emerald-50 text-brand-forest',
  },
  draft: {
    label: 'খসড়া',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  cancelled: {
    label: 'বাতিল',
    badgeClass: 'border-app-error/30 bg-red-50 text-app-error',
  },
  archived: {
    label: 'আর্কাইভড',
    badgeClass: 'border-app-border bg-app-bg text-app-muted',
  },
  expired: {
    label: 'মেয়াদোত্তীর্ণ',
    badgeClass: 'border-app-border bg-app-bg text-app-muted',
  },
  superseded: {
    label: 'প্রতিস্থাপিত',
    badgeClass: 'border-app-border bg-app-bg text-app-muted',
  },
  pending: {
    label: 'অপেক্ষমাণ',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  successful: {
    label: 'সফল (সিমুলেটেড)',
    badgeClass: 'border-brand-sage/45 bg-emerald-50 text-brand-forest',
  },
  completed: {
    label: 'সম্পন্ন',
    badgeClass: 'border-brand-sage/45 bg-emerald-50 text-brand-forest',
  },
  partial: {
    label: 'আংশিক',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  failed: {
    label: 'ব্যর্থ',
    badgeClass: 'border-app-error/30 bg-red-50 text-app-error',
  },
  submitted: {
    label: 'জমা দেওয়া',
    badgeClass: 'border-brand-sage/45 bg-emerald-50 text-brand-forest',
  },
  auto_submitted: {
    label: 'স্বয়ংক্রিয় জমা',
    badgeClass: 'border-brand-forest/30 bg-teal-50 text-brand-forest',
  },
  in_progress: {
    label: 'চলমান',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
  },
}
