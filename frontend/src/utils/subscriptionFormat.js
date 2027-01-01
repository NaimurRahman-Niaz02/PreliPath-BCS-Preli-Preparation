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

export function getTransactionStatusMeta(status) {
  switch (status) {
    case 'successful':
      return {
        label: 'সফল (সিমুলেটেড)',
        badgeClass: 'bg-brand-sage/15 text-brand-forest',
      }
    case 'pending':
      return {
        label: 'অপেক্ষমাণ (সিমুলেটেড)',
        badgeClass: 'bg-brand-cream text-brand-maroon',
      }
    case 'cancelled':
      return {
        label: 'বাতিল (সিমুলেটেড)',
        badgeClass: 'border border-app-border bg-app-bg text-app-muted',
      }
    case 'expired':
      return {
        label: 'মেয়াদোত্তীর্ণ (সিমুলেটেড)',
        badgeClass: 'bg-brand-maroon/10 text-brand-maroon',
      }
    default:
      return {
        label: `${status || 'অজানা'} (সিমুলেটেড)`,
        badgeClass: 'border border-app-border bg-app-bg text-app-muted',
      }
  }
}
