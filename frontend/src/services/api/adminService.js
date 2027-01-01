import { apiClient } from './apiClient.js'

export async function getAdminOverview() {
  return apiClient.get('/admin/overview', { credentials: 'include' })
}

export async function getAdminUsers() {
  return apiClient.get('/admin/users', { credentials: 'include' })
}
