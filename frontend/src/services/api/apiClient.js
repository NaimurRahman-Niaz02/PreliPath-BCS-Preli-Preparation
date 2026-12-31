const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000/api/v1'

const rawBaseUrl = import.meta.env.VITE_API_BASE_URL
export const API_BASE_URL = (
  typeof rawBaseUrl === 'string' && rawBaseUrl.trim() !== ''
    ? rawBaseUrl.trim()
    : DEFAULT_API_BASE_URL
).replace(/\/+$/, '')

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

export async function request(endpoint, options = {}) {
  const { headers, ...restOptions } = options
  const url = buildUrl(endpoint)

  let response
  try {
    response = await fetch(url, {
      ...restOptions,
      headers: {
        Accept: 'application/json',
        ...headers,
      },
    })
  } catch (error) {
    throw new ApiError('ব্যাকএন্ড সার্ভারের সাথে নেটওয়ার্ক সংযোগ স্থাপন করা যায়নি।', {
      code: 'NETWORK_ERROR',
      details: error instanceof Error ? error.message : String(error),
    })
  }

  const data = await parseJsonSafely(response)

  if (!response.ok) {
    const serverMessage =
      data && typeof data === 'object' && typeof data.detail === 'string'
        ? data.detail
        : `সার্ভার ত্রুটি (HTTP ${response.status})`

    throw new ApiError(serverMessage, {
      status: response.status,
      code: 'HTTP_ERROR',
      details: data,
    })
  }

  return data
}

export const apiClient = {
  get: (endpoint, options = {}) => request(endpoint, { ...options, method: 'GET' }),
}
