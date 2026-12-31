import { apiClient, ApiError } from './apiClient'

export async function checkBackendHealth() {
  const payload = await apiClient.get('/health')

  if (!payload || typeof payload !== 'object' || payload.status !== 'ok') {
    throw new ApiError('ব্যাকএন্ড হেলথ রেসপন্স সঠিক নয়।', {
      code: 'INVALID_HEALTH_PAYLOAD',
      details: payload,
    })
  }

  return payload
}
