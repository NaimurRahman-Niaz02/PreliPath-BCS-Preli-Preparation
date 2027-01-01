const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']

const OPTION_LABELS_BN = {
  A: 'ক',
  B: 'খ',
  C: 'গ',
  D: 'ঘ',
}

export function toBanglaDigits(value) {
  return String(value ?? '').replace(/\d/g, (digit) => BANGLA_DIGITS[Number(digit)])
}

export function getBengaliOptionLabel(key) {
  const normalized = String(key ?? '').trim().toUpperCase()
  return OPTION_LABELS_BN[normalized] ?? normalized
}

export function computeServerOffsetMs(serverTimeUtcIso) {
  if (!serverTimeUtcIso) return 0
  const parsed = new Date(serverTimeUtcIso).getTime()
  if (Number.isNaN(parsed)) return 0
  return parsed - Date.now()
}

export function computeDeadlineRemainingSeconds(
  expiresAtIso,
  serverOffsetMs = 0,
  nowMs = Date.now()
) {
  if (!expiresAtIso) return 0
  const deadlineMs = new Date(expiresAtIso).getTime()
  if (Number.isNaN(deadlineMs)) return 0
  return Math.max(0, Math.floor((deadlineMs - (nowMs + serverOffsetMs)) / 1000))
}

export function formatClockTimer(secondsRemaining) {
  const total = Math.max(0, Math.floor(Number(secondsRemaining) || 0))
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const mm = String(mins).padStart(2, '0')
  const ss = String(secs).padStart(2, '0')
  if (hours > 0) {
    const hh = String(hours).padStart(2, '0')
    return toBanglaDigits(`${hh}:${mm}:${ss}`)
  }
  return toBanglaDigits(`${mm}:${ss}`)
}

export function formatSecondsDurationBangla(totalSeconds) {
  const total = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const parts = []
  if (hours > 0) parts.push(`${toBanglaDigits(hours)} ঘণ্টা`)
  if (mins > 0) parts.push(`${toBanglaDigits(mins)} মিনিট`)
  if (secs > 0 || parts.length === 0) parts.push(`${toBanglaDigits(secs)} সেকেন্ড`)
  return parts.join(' ')
}

export function formatScoreBangla(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—'
  }
  const rounded = Math.round(Number(value) * 100) / 100
  const formatted = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, '')
  return toBanglaDigits(formatted)
}

export function formatDhakaDate(dateOrIso, timeZone = 'Asia/Dhaka') {
  if (!dateOrIso) return '—'
  const raw = String(dateOrIso).trim()
  const target = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T12:00:00+06:00`) : new Date(raw)
  if (Number.isNaN(target.getTime())) return raw
  return new Intl.DateTimeFormat('bn-BD', {
    timeZone,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(target)
}

export function formatDhakaDateTime(isoString, timeZone = 'Asia/Dhaka') {
  if (!isoString) return '—'
  const target = new Date(isoString)
  if (Number.isNaN(target.getTime())) return '—'
  return new Intl.DateTimeFormat('bn-BD', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(target)
}

export function formatLocalTimeBangla(time24Str) {
  if (!time24Str) return '—'
  const [rawHour, rawMinute] = String(time24Str).trim().split(':')
  const hour24 = Number.parseInt(rawHour, 10)
  const minute = Number.parseInt(rawMinute ?? '0', 10)
  if (Number.isNaN(hour24) || Number.isNaN(minute)) {
    return String(time24Str)
  }

  let period = 'রাত'
  if (hour24 >= 4 && hour24 < 6) period = 'ভোর'
  else if (hour24 >= 6 && hour24 < 12) period = 'সকাল'
  else if (hour24 >= 12 && hour24 < 15) period = 'দুপুর'
  else if (hour24 >= 15 && hour24 < 18) period = 'বিকাল'
  else if (hour24 >= 18 && hour24 < 20) period = 'সন্ধ্যা'

  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  const minuteStr = String(minute).padStart(2, '0')
  return `${period} ${toBanglaDigits(hour12)}:${toBanglaDigits(minuteStr)}`
}

export function formatCountdownDurationBangla(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const days = Math.floor(safeSeconds / 86400)
  const hours = Math.floor((safeSeconds % 86400) / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const seconds = safeSeconds % 60

  if (days > 0) {
    return hours > 0
      ? `${toBanglaDigits(days)} দিন ${toBanglaDigits(hours)} ঘণ্টা বাকি`
      : `${toBanglaDigits(days)} দিন বাকি`
  }
  if (hours > 0) {
    return `${toBanglaDigits(hours)} ঘণ্টা ${toBanglaDigits(minutes)} মিনিট বাকি`
  }
  if (minutes > 0) {
    return `${toBanglaDigits(minutes)} মিনিট ${toBanglaDigits(seconds)} সেকেন্ড বাকি`
  }
  return `${toBanglaDigits(seconds)} সেকেন্ড বাকি`
}

export function computeLiveCountdown(
  { startsAtUtc, endsAtUtc, isWithinWindow = false, secondsUntilStart = 0, secondsUntilEnd = 0 },
  serverOffsetMs = 0,
  nowMs = Date.now()
) {
  const effectiveNow = nowMs + serverOffsetMs
  const startMs = startsAtUtc ? new Date(startsAtUtc).getTime() : NaN
  const endMs = endsAtUtc ? new Date(endsAtUtc).getTime() : NaN

  if (!Number.isNaN(startMs) && !Number.isNaN(endMs)) {
    if (effectiveNow >= endMs) {
      return {
        phase: 'ended',
        label: 'সময় শেষ',
        secondsRemaining: 0,
      }
    }
    if (effectiveNow >= startMs) {
      const remEnd = Math.max(0, Math.floor((endMs - effectiveNow) / 1000))
      return {
        phase: 'started',
        label: `চলমান (${formatCountdownDurationBangla(remEnd)})`,
        secondsRemaining: remEnd,
      }
    }
    const remStart = Math.max(0, Math.floor((startMs - effectiveNow) / 1000))
    return {
      phase: 'upcoming',
      label: formatCountdownDurationBangla(remStart),
      secondsRemaining: remStart,
    }
  }

  if (isWithinWindow) {
    return {
      phase: 'started',
      label: `চলমান (${formatCountdownDurationBangla(secondsUntilEnd)})`,
      secondsRemaining: secondsUntilEnd,
    }
  }
  return {
    phase: 'upcoming',
    label: formatCountdownDurationBangla(secondsUntilStart),
    secondsRemaining: secondsUntilStart,
  }
}

export function formatMarksRule(examMode) {
  if (!examMode) return '+১ / -০.৫'
  const correct = Number(examMode.correct_marks ?? 1)
  const incorrect = Number(examMode.incorrect_marks ?? -0.5)
  const correctText = `+${toBanglaDigits(correct)}`
  const incorrectText = toBanglaDigits(incorrect)
  return `${correctText}, ভুল ${incorrectText}`
}

export function buildExamDetailsPath(examOrOccurrence) {
  if (!examOrOccurrence?.slug) return '/exams'
  if (
    examOrOccurrence.availability_type === 'daily_scheduled' &&
    examOrOccurrence.occurrence_date
  ) {
    return `/exams/${examOrOccurrence.slug}?date=${encodeURIComponent(
      examOrOccurrence.occurrence_date
    )}`
  }
  return `/exams/${examOrOccurrence.slug}`
}
