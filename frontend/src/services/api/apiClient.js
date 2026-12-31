const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000/api/v1'

const rawBaseUrl = import.meta.env?.VITE_API_BASE_URL
export const API_BASE_URL = (
  typeof rawBaseUrl === 'string' && rawBaseUrl.trim() !== ''
    ? rawBaseUrl.trim()
    : DEFAULT_API_BASE_URL
).replace(/\/+$/, '')

let accessTokenProvider = () => null
let unauthorizedRefreshHandler = null
let activeRefreshPromise = null

export function configureAuthClient({ getAccessToken, onUnauthorized }) {
  accessTokenProvider = typeof getAccessToken === 'function' ? getAccessToken : () => null
  unauthorizedRefreshHandler = typeof onUnauthorized === 'function' ? onUnauthorized : null
}

export class ApiError extends Error {
  constructor(message, { status = null, code = 'API_ERROR', details = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

function buildUrl(endpoint) {
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`
  return `${API_BASE_URL}${normalizedPath}`
}

function readCookieValue(name) {
  if (typeof document === 'undefined' || !document.cookie) {
    return null
  }
  const cookies = document.cookie.split(';')
  for (const cookie of cookies) {
    const [rawKey, ...rawValParts] = cookie.trim().split('=')
    if (rawKey === name) {
      return decodeURIComponent(rawValParts.join('='))
    }
  }
  return null
}

function getCsrfHeaders(method) {
  const upperMethod = (method || 'GET').toUpperCase()
  if (['GET', 'HEAD', 'OPTIONS'].includes(upperMethod)) {
    return {}
  }

  const csrfHeaders = {
    'X-Requested-With': 'XMLHttpRequest',
  }
  const csrfToken =
    readCookieValue('csrf_token') ||
    readCookieValue('XSRF-TOKEN') ||
    readCookieValue('prelipath_csrf')
  if (csrfToken) {
    csrfHeaders['X-CSRF-Token'] = csrfToken
  }
  return csrfHeaders
}

async function parseJsonSafely(response) {
  const contentType = response.headers.get('content-type') || ''
  const text = await response.text()

  if (!text) {
    return null
  }

  if (!contentType.includes('application/json')) {
    throw new ApiError('সার্ভার থেকে সঠিক JSON তথ্য পাওয়া যায়নি।', {
      status: response.status,
      code: 'INVALID_JSON',
      details: text,
    })
  }

  try {
    return JSON.parse(text)
  } catch {
    throw new ApiError('সার্ভারের পাঠানো তথ্য বিশ্লেষণ করা যায়নি।', {
      status: response.status,
      code: 'INVALID_JSON',
      details: text,
    })
  }
}

async function runSingleFlightRefresh() {
  if (!unauthorizedRefreshHandler) {
    return null
  }
  if (!activeRefreshPromise) {
    activeRefreshPromise = Promise.resolve()
      .then(() => unauthorizedRefreshHandler())
      .finally(() => {
        activeRefreshPromise = null
      })
  }
  return activeRefreshPromise
}

export async function request(endpoint, options = {}) {
  const {
    headers = {},
    body,
    skipAuth = false,
    skipRefreshRetry = false,
    credentials = 'same-origin',
    method = 'GET',
    ...restOptions
  } = options

  const url = buildUrl(endpoint)
  const requestHeaders = {
    Accept: 'application/json',
    ...getCsrfHeaders(method),
    ...headers,
  }

  let serializedBody = body
  if (
    body !== undefined &&
    body !== null &&
    typeof body === 'object' &&
    !(body instanceof FormData) &&
    !(body instanceof URLSearchParams)
  ) {
    serializedBody = JSON.stringify(body)
    if (!requestHeaders['Content-Type']) {
      requestHeaders['Content-Type'] = 'application/json'
    }
  }

  if (!skipAuth && !requestHeaders.Authorization) {
    const token = accessTokenProvider()
    if (token) {
      requestHeaders.Authorization = `Bearer ${token}`
    }
  }

  let response
  try {
    response = await fetch(url, {
      ...restOptions,
      method,
      credentials,
      headers: requestHeaders,
      body: serializedBody,
    })
  } catch (error) {
    throw new ApiError('ব্যাকএন্ড সার্ভারের সাথে নেটওয়ার্ক সংযোগ স্থাপন করা যায়নি।', {
      code: 'NETWORK_ERROR',
      details: error instanceof Error ? error.message : String(error),
    })
  }

  if (
    response.status === 401 &&
    !skipAuth &&
    !skipRefreshRetry &&
    unauthorizedRefreshHandler
  ) {
    const nextToken = await runSingleFlightRefresh()
    if (nextToken) {
      return request(endpoint, {
        ...options,
        headers: {
          ...headers,
          Authorization: `Bearer ${nextToken}`,
        },
        skipRefreshRetry: true,
      })
    }
  }

  const data = await parseJsonSafely(response)

  if (!response.ok) {
    const serverCode =
      data && typeof data === 'object'
        ? data.status || data.code || 'HTTP_ERROR'
        : 'HTTP_ERROR'

    const serverMessage =
      data && typeof data === 'object'
        ? (typeof data.message === 'string' && data.message) ||
          (typeof data.detail === 'string' && data.detail) ||
          `সার্ভার ত্রুটি (HTTP ${response.status})`
        : `সার্ভার ত্রুটি (HTTP ${response.status})`

    throw new ApiError(serverMessage, {
      status: response.status,
      code: serverCode,
      details: data,
    })
  }

  return data
}

export const apiClient = {
  get: (endpoint, options = {}) => request(endpoint, { ...options, method: 'GET' }),
  post: (endpoint, body, options = {}) =>
    request(endpoint, { ...options, method: 'POST', body }),
  put: (endpoint, body, options = {}) =>
    request(endpoint, { ...options, method: 'PUT', body }),
  patch: (endpoint, body, options = {}) =>
    request(endpoint, { ...options, method: 'PATCH', body }),
  delete: (endpoint, options = {}) =>
    request(endpoint, { ...options, method: 'DELETE' }),
}
