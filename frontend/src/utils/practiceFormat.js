const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']

const BANGLA_TO_ENGLISH_MAP = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
}

const OPTION_LABELS_BN = {
  A: 'ক',
  B: 'খ',
  C: 'গ',
  D: 'ঘ',
}

export function toBanglaDigits(value) {
  return String(value ?? '').replace(/\d/g, (digit) => BANGLA_DIGITS[Number(digit)])
}

export function toEnglishDigits(value) {
  return String(value ?? '').replace(/[০-৯]/g, (digit) => BANGLA_TO_ENGLISH_MAP[digit] ?? digit)
}

export function parsePositiveQuestionNumber(rawInput) {
  const normalized = toEnglishDigits(String(rawInput ?? '').trim())
  if (!normalized || !/^\d+$/.test(normalized)) {
    return {
      valid: false,
      number: null,
      error: 'অনুগ্রহ করে ১ বা তার বেশি একটি সঠিক প্রশ্ন নম্বর লিখুন (যেমন: ৪ বা ৪)।',
    }
  }

  const parsed = Number.parseInt(normalized, 10)
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return {
      valid: false,
      number: null,
      error: 'প্রশ্ন নম্বর অবশ্যই ১ বা তার বেশি হতে হবে।',
    }
  }

  return {
    valid: true,
    number: parsed,
    error: null,
  }
}

export function getBengaliOptionLabel(optionKey) {
  const normalized = String(optionKey ?? '').trim().toUpperCase()
  return OPTION_LABELS_BN[normalized] ?? normalized
}

export function filterSubjectsByQuery(subjects, query) {
  const list = Array.isArray(subjects) ? subjects : []
  const cleaned = String(query ?? '').trim().toLowerCase()
  if (!cleaned) {
    return list
  }

  return list.filter((subject) => {
    const nameBn = String(subject?.name_bn ?? '').toLowerCase()
    const nameEn = String(subject?.name ?? '').toLowerCase()
    const slug = String(subject?.slug ?? '').toLowerCase()
    return nameBn.includes(cleaned) || nameEn.includes(cleaned) || slug.includes(cleaned)
  })
}
