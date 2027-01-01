const READING_POSITION_PREFIX = 'prelipath:practice:reading_position:v1:'
const READING_FONT_SIZE_KEY = 'prelipath:practice:font_size:v1'
const VALID_FONT_SIZES = new Set(['compact', 'normal', 'large'])

function resolveStorage(explicitStorage) {
  if (explicitStorage) {
    return explicitStorage
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage
  }
  return null
}

function positionStorageKey(subjectSlug) {
  return `${READING_POSITION_PREFIX}${String(subjectSlug ?? '').trim().toLowerCase()}`
}

export function getReadingPosition(subjectSlug, storage = null) {
  const store = resolveStorage(storage)
  const cleanSlug = String(subjectSlug ?? '').trim().toLowerCase()
  if (!store || !cleanSlug) {
    return null
  }

  try {
    const raw = store.getItem(positionStorageKey(cleanSlug))
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') {
      return null
    }

    const page = Number(parsed.page)
    const lastQuestionNumber = Number(parsed.lastQuestionNumber)
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(lastQuestionNumber) || lastQuestionNumber < 1) {
      return null
    }

    return {
      subjectSlug: cleanSlug,
      page,
      lastQuestionNumber,
      rangeStart: Number.isInteger(Number(parsed.rangeStart)) ? Number(parsed.rangeStart) : null,
      rangeEnd: Number.isInteger(Number(parsed.rangeEnd)) ? Number(parsed.rangeEnd) : null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    }
  } catch {
    return null
  }
}

export function saveReadingPosition(
  subjectSlug,
  { page, lastQuestionNumber, rangeStart = null, rangeEnd = null },
  storage = null
) {
  const store = resolveStorage(storage)
  const cleanSlug = String(subjectSlug ?? '').trim().toLowerCase()
  if (!store || !cleanSlug) {
    return null
  }

  const parsedPage = Number(page)
  const parsedQuestionNumber = Number(lastQuestionNumber)
  if (!Number.isInteger(parsedPage) || parsedPage < 1 || !Number.isInteger(parsedQuestionNumber) || parsedQuestionNumber < 1) {
    return null
  }

  const payload = {
    subjectSlug: cleanSlug,
    page: parsedPage,
    lastQuestionNumber: parsedQuestionNumber,
    rangeStart: Number.isInteger(Number(rangeStart)) ? Number(rangeStart) : null,
    rangeEnd: Number.isInteger(Number(rangeEnd)) ? Number(rangeEnd) : null,
    updatedAt: new Date().toISOString(),
  }

  try {
    store.setItem(positionStorageKey(cleanSlug), JSON.stringify(payload))
    return payload
  } catch {
    return null
  }
}

export function clearReadingPosition(subjectSlug, storage = null) {
  const store = resolveStorage(storage)
  const cleanSlug = String(subjectSlug ?? '').trim().toLowerCase()
  if (!store || !cleanSlug) {
    return
  }

  try {
    store.removeItem(positionStorageKey(cleanSlug))
  } catch {
    // Ignore storage quota or restricted-context errors.
  }
}

export function getReadingFontSize(storage = null) {
  const store = resolveStorage(storage)
  if (!store) {
    return 'normal'
  }
  try {
    const value = store.getItem(READING_FONT_SIZE_KEY)
    return VALID_FONT_SIZES.has(value) ? value : 'normal'
  } catch {
    return 'normal'
  }
}

export function saveReadingFontSize(size, storage = null) {
  const normalized = VALID_FONT_SIZES.has(size) ? size : 'normal'
  const store = resolveStorage(storage)
  if (!store) {
    return normalized
  }
  try {
    store.setItem(READING_FONT_SIZE_KEY, normalized)
  } catch {
    // Ignore restricted-context errors.
  }
  return normalized
}
