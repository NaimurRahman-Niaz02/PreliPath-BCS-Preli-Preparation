const PENDING_RETRY_PREFIX = 'prelipath:mistake_vault:pending_retry:v1:'

function resolveStorage(explicitStorage) {
  if (explicitStorage) {
    return explicitStorage
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage
  }
  return null
}

function buildPendingKey(userId, itemId) {
  const cleanUser = String(userId ?? 'anon').trim() || 'anon'
  const cleanItem = String(itemId ?? '').trim()
  return `${PENDING_RETRY_PREFIX}${cleanUser}:${cleanItem}`
}

function generateUuidKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `mv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function normalizeRetrySelection(value) {
  if (value === null || value === undefined || String(value).trim() === '') {
    return null
  }
  return String(value).trim().toUpperCase()
}

export function getPendingRetryAttempt(userId, itemId, storage = null) {
  const store = resolveStorage(storage)
  if (!store || !itemId) {
    return null
  }
  try {
    const raw = store.getItem(buildPendingKey(userId, itemId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed.key !== 'string' || !parsed.key.trim()) {
      return null
    }
    return {
      key: parsed.key,
      selectedAnswer: normalizeRetrySelection(parsed.selectedAnswer),
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : null,
    }
  } catch {
    return null
  }
}

export function getOrCreatePendingRetryKey(
  userId,
  itemId,
  selectedAnswer,
  storage = null
) {
  const normalized = normalizeRetrySelection(selectedAnswer)
  const existing = getPendingRetryAttempt(userId, itemId, storage)
  if (existing && existing.selectedAnswer === normalized) {
    return existing.key
  }

  const nextKey = generateUuidKey()
  const store = resolveStorage(storage)
  if (store && itemId) {
    try {
      store.setItem(
        buildPendingKey(userId, itemId),
        JSON.stringify({
          key: nextKey,
          selectedAnswer: normalized,
          createdAt: new Date().toISOString(),
        })
      )
    } catch {
      // Ignore storage quota or restricted-context errors cleanly.
    }
  }
  return nextKey
}

export function clearPendingRetryAttempt(userId, itemId, storage = null) {
  const store = resolveStorage(storage)
  if (!store || !itemId) {
    return
  }
  try {
    store.removeItem(buildPendingKey(userId, itemId))
  } catch {
    // Ignore storage errors cleanly.
  }
}
