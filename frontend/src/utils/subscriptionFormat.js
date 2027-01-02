export function formatSubscriptionDate(isoString) {
  if (!isoString) {
    return '—'
  }
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  return new Intl.DateTimeFormat('bn-BD', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function formatMoney(amount, currency = 'BDT') {
  if (amount === null || amount === undefined || amount === '') {
    return '০'
  }
  const numeric = Number(amount)
  if (Number.isNaN(numeric)) {
    return `${amount} ${currency}`
  }
  const formatted = new Intl.NumberFormat('bn-BD', {
    minimumFractionDigits: numeric % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(numeric)
  return currency === 'BDT' ? `৳${formatted}` : `${formatted} ${currency}`
}

export function formatBillingCycleLabel(cycle) {
  if (cycle === 'yearly') {
    return 'বার্ষিক (১ বছর)'
  }
  if (cycle === 'monthly') {
    return 'মাসিক (১ মাস)'
  }
  return '—'
}

export const DEFAULT_FREE_FEATURES_BN = [
  'সকল বিষয়ের প্রশ্নব্যাংক ও টপিকভিত্তিক অনুশীলন',
  'দৈনিক কুইক কমিউট ও নির্ধারিত মক পরীক্ষায় অংশগ্রহণ',
  'পরীক্ষার তাৎক্ষণিক ফলাফল ও ভুলের খাতা সংরক্ষণ',
  'দৈনিক নির্ধারিত সীমায় AI প্রশ্ন ব্যাখ্যা সুবিধা',
]

export const DEFAULT_PRO_FEATURES_BN = [
  'ফ্রি প্ল্যানের সকল অনুশীলন ও পরীক্ষার সম্পূর্ণ সুবিধা',
  'সীমাহীন AI প্রশ্ন ব্যাখ্যা ও তাৎক্ষণিক কনসেপ্ট সমাধান',
  'AI দুর্বলতা বিশ্লেষণ — বিষয় ও টপিকভিত্তিক ব্যক্তিগত রিপোর্ট',
  'ব্যক্তিগতকৃত AI স্টাডি প্ল্যান ও দৈনিক অনুশীলন রুটিন',
  'সীমাহীন ভুলের খাতা রিভিশন ও অগ্রগতি পর্যবেক্ষণ',
]

export function getTransactionStatusMeta(status) {
  switch (status) {
    case 'successful':
      return {
        label: 'সফল',
        badgeClass: 'bg-brand-sage/15 text-brand-forest',
      }
    case 'pending':
      return {
        label: 'অপেক্ষমাণ',
        badgeClass: 'bg-brand-cream text-brand-maroon',
      }
    case 'cancelled':
      return {
        label: 'বাতিল',
        badgeClass: 'border border-app-border bg-app-bg text-app-muted',
      }
    case 'expired':
      return {
        label: 'মেয়াদোত্তীর্ণ',
        badgeClass: 'bg-brand-maroon/10 text-brand-maroon',
      }
    default:
      return {
        label: status || 'অজানা',
        badgeClass: 'border border-app-border bg-app-bg text-app-muted',
      }
  }
}
