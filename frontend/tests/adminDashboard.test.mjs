import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { createServer } from 'vite'
import { ApiError } from '../src/services/api/apiClient.js'
import {
  getAdminAIUsageOverview,
  getAdminAuditLogs,
  getAdminOverview,
  getAdminUsers,
  previewAdminCsvImport,
  updateAdminSetting,
  updateAdminUserStatus,
} from '../src/services/api/adminService.js'
import {
  buildAdminBreadcrumbs,
  formatAdminNumber,
  formatMoneyBdt,
} from '../src/utils/adminFormat.js'

const sampleOverview = {
  period: '30d',
  timezone: 'Asia/Dhaka',
  total_users: 42,
  active_users: 40,
  student_count: 40,
  admin_count: 2,
  pending_registrations_count: 1,
  active_sessions_count: 15,
  total_subjects: 10,
  total_topics: 31,
  total_questions: 50,
  user_stats: {
    total_users: 42,
    student_count: 40,
    admin_count: 2,
    active_accounts: 40,
    new_registrations: 7,
    active_sessions: 15,
    pending_registrations: 1,
  },
  subscription_stats: {
    free_users: 32,
    active_pro_subscribers: 10,
    expired_subscriptions: 2,
    pending_transactions: 0,
    successful_transactions: 12,
    failed_transactions: 1,
    payments_are_simulated: true,
  },
  question_bank_stats: {
    active_questions: 50,
    inactive_questions: 2,
    total_subjects: 10,
    total_topics: 31,
    import_batches: 1,
  },
  exam_stats: {
    total_exams: 3,
    published_exams: 2,
    draft_exams: 1,
    archived_or_cancelled_exams: 0,
    total_attempts: 25,
    completed_attempts: 22,
  },
  ai_stats: {
    total_requests: 19,
    completed_requests: 18,
    failed_requests: 1,
    gemini_requests: 18,
    mock_requests: 1,
    total_tokens: 4500,
  },
  charts: {
    registration_trend: [{ date: '2027-01-01', count: 3 }, { date: '2027-01-02', count: 4 }],
    subscription_distribution: [{ label: 'Free', count: 32 }, { label: 'Pro (Active)', count: 10 }],
    exam_attempt_trend: [{ date: '2027-01-02', count: 6 }],
    ai_request_trend: [{ date: '2027-01-02', count: 5 }],
    question_bank_by_subject: [{ subject_id: 's1', name: 'বাংলাদেশ বিষয়াবলি', active_questions: 5 }],
  },
  recent_activity: {
    recent_users: [{ id: 'u-1', full_name: 'Rafi Ahmed', email: 'rafi@example.com', created_at: '2027-01-02T05:00:00Z' }],
    recent_exam_attempts: [],
    recent_transactions: [{ id: 'tx-1', user_name: 'Rafi Ahmed', plan_code: 'PRO', amount: 199, currency: 'BDT', transaction_reference: 'SIM-1', is_simulated: true, status: 'successful' }],
    recent_ai_interactions: [],
    recent_audit_logs: [],
  },
}

test('adminFormat utilities build breadcrumbs and format Bangla metrics', () => {
  const crumbs = buildAdminBreadcrumbs('/admin/question-bank/imports')
  assert.equal(crumbs[0].label, 'অ্যাডমিন প্যানেল')
  assert.equal(crumbs.at(-1).label, 'CSV ইমপোর্ট')
  assert.equal(crumbs.at(-1).to, null)

  assert.equal(formatAdminNumber(50), '৫০')
  assert.equal(formatMoneyBdt(199, 'BDT'), '১৯৯ ৳')
})

test('adminService wrappers call expected admin API endpoints and propagate ApiError', async () => {
  const originalFetch = globalThis.fetch
  const requests = []

  globalThis.fetch = async (url, init = {}) => {
    requests.push({ url: String(url), method: init.method || 'GET', body: init.body })
    if (String(url).includes('/admin/overview')) {
      return new Response(JSON.stringify(sampleOverview), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (String(url).includes('/admin/settings/mistake_vault_mastery_threshold')) {
      return new Response(JSON.stringify({ setting_key: 'mistake_vault_mastery_threshold', setting_value: { value: 3 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return new Response(
      JSON.stringify({ code: 'forbidden', message: 'অনুমোদিত নয়' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } }
    )
  }

  try {
    const ov = await getAdminOverview({ period: '7d' })
    assert.equal(ov.total_users, 42)
    assert.ok(requests[0].url.includes('/admin/overview?period=7d'))

    await updateAdminSetting('mistake_vault_mastery_threshold', { value: 3 })
    assert.equal(requests.at(-1).method, 'PATCH')
    assert.deepEqual(JSON.parse(requests.at(-1).body), { setting_value: { value: 3 } })

    const fd = new FormData()
    fd.append('file', new Blob(['a,b\n1,2']), 'test.csv')
    await assert.rejects(
      () => previewAdminCsvImport(fd),
      (err) => err instanceof ApiError && err.status === 403
    )

    await assert.rejects(() => getAdminUsers({ q: 'rafi' }))
    await assert.rejects(() => updateAdminUserStatus('u-1', { is_active: false }))
    await assert.rejects(() => getAdminAIUsageOverview({ provider: 'gemini' }))
    await assert.rejects(() => getAdminAuditLogs({ page: 1 }))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Admin Portal pages, sidebar, dialogs, and ProtectedRoute render cleanly across roles and states', async () => {
  const vite = await createServer({
    root: '/home/naim/WorkSpace/Projects/assessment/PreliPath-BCS-Preli-Preparation/frontend',
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  })

  try {
    const [
      { AuthContext, AUTH_STATE },
      { default: ProtectedRoute },
      { default: AdminConfirmDialog },
      { default: AdminOverviewPage },
      { default: AdminUsersPage },
      { default: AdminSubscriptionsPage },
      { default: AdminSettingsPage },
      { default: AdminAuditLogsPage },
    ] = await Promise.all([
      vite.ssrLoadModule('/src/contexts/AuthContext.jsx'),
      vite.ssrLoadModule('/src/routes/ProtectedRoute.jsx'),
      vite.ssrLoadModule('/src/components/admin/AdminConfirmDialog.jsx'),
      vite.ssrLoadModule('/src/pages/admin/AdminOverviewPage.jsx'),
      vite.ssrLoadModule('/src/pages/admin/AdminUsersPage.jsx'),
      vite.ssrLoadModule('/src/pages/admin/AdminSubscriptionsPage.jsx'),
      vite.ssrLoadModule('/src/pages/admin/AdminSettingsPage.jsx'),
      vite.ssrLoadModule('/src/pages/admin/AdminAuditLogsPage.jsx'),
    ])

    const adminAuth = {
      authStatus: AUTH_STATE.AUTHENTICATED,
      isAuthenticated: true,
      isInitializing: false,
      isAdmin: true,
      hasRole: (roles) => roles.includes('admin'),
      user: { id: 'adm-1', full_name: 'Admin Boss', email: 'admin@example.com', role: 'admin' },
      logout: async () => {},
    }

    const studentAuth = {
      ...adminAuth,
      isAdmin: false,
      hasRole: (roles) => roles.includes('student'),
      user: { id: 'stu-1', full_name: 'Student', email: 'student@example.com', role: 'student' },
    }

    const renderAdminRoute = (node, authVal = adminAuth, path = '/admin') =>
      renderToStaticMarkup(
        React.createElement(
          AuthContext.Provider,
          { value: authVal },
          React.createElement(
            MemoryRouter,
            { initialEntries: [path] },
            React.createElement(
              Routes,
              null,
              React.createElement(Route, { path: '*', element: node })
            )
          )
        )
      )

    // 1. Student blocked by ProtectedRoute(allowedRoles=['admin'])
    const blockedHtml = renderAdminRoute(
      React.createElement(
        ProtectedRoute,
        { allowedRoles: ['admin'] },
        React.createElement(AdminOverviewPage, { initialOverview: sampleOverview })
      ),
      studentAuth
    )
    assert.ok(blockedHtml.includes('প্রবেশাধিকার অনুমোদিত নয়'))
    assert.ok(!blockedHtml.includes('প্ল্যাটফর্ম অপারেশনাল সারসংক্ষেপ'))

    // 2. Overview renders sidebar, breadcrumbs, KPIs, charts, and recent feeds
    const overviewHtml = renderAdminRoute(
      React.createElement(AdminOverviewPage, { initialOverview: sampleOverview }),
      adminAuth,
      '/admin'
    )
    assert.ok(overviewHtml.includes('প্ল্যাটফর্ম অপারেশনাল সারসংক্ষেপ'))
    assert.ok(overviewHtml.includes('অ্যাডমিন পোর্টাল'))
    assert.ok(overviewHtml.includes('/admin/question-bank/imports'))
    assert.ok(overviewHtml.includes('Rafi Ahmed'))

    // 3. Error state renders cleanly
    const errorHtml = renderAdminRoute(
      React.createElement(AdminOverviewPage, { initialError: 'সার্ভার ত্রুটি' }),
      adminAuth,
      '/admin'
    )
    assert.ok(errorHtml.includes('সার্ভার ত্রুটি'))

    // 4. Users table renders user rows and filters
    const usersHtml = renderAdminRoute(
      React.createElement(AdminUsersPage, {
        initialData: {
          users: [
            {
              id: 'u-1',
              full_name: 'Rafi Ahmed',
              email: 'rafi@example.com',
              role: 'student',
              effective_plan: 'PRO',
              auth_providers: ['email'],
              is_verified: true,
              is_active: true,
              created_at: '2027-01-02T05:00:00Z',
            },
          ],
          pagination: { page: 1, total_pages: 1, total_items: 1, has_prev: false, has_next: false },
        },
      }),
      adminAuth,
      '/admin/users'
    )
    assert.ok(usersHtml.includes('ব্যবহারকারী ব্যবস্থাপনা'))
    assert.ok(usersHtml.includes('Rafi Ahmed'))

    // 5. Subscriptions & Simulated disclaimer renders clearly
    const subsHtml = renderAdminRoute(
      React.createElement(AdminSubscriptionsPage, {
        initialSubscriptions: {
          overview: sampleOverview.subscription_stats,
          items: [],
          pagination: { page: 1, total_pages: 1, total_items: 0 },
        },
      }),
      adminAuth,
      '/admin/subscriptions'
    )
    assert.ok(subsHtml.includes('সিমুলেটেড চেকআউট'))

    // 6. Settings & Audit logs render safely without secrets
    const settingsHtml = renderAdminRoute(
      React.createElement(AdminSettingsPage, {
        initialSettings: {
          items: [
            { setting_key: 'mistake_vault_mastery_threshold', setting_value: { value: 2 }, updated_at: '2027-01-02T05:00:00Z' },
          ],
        },
      }),
      adminAuth,
      '/admin/settings'
    )
    assert.ok(settingsHtml.includes('mistake_vault_mastery_threshold'))

    const auditHtml = renderAdminRoute(
      React.createElement(AdminAuditLogsPage, {
        initialData: {
          items: [
            {
              id: 'log-1',
              action: 'platform_setting_updated',
              entity_type: 'platform_setting',
              actor_name: 'Admin Boss',
              details: { setting_key: 'mistake_vault_mastery_threshold' },
              created_at: '2027-01-02T05:00:00Z',
            },
          ],
          pagination: { page: 1, total_pages: 1, total_items: 1 },
        },
      }),
      adminAuth,
      '/admin/audit-logs'
    )
    assert.ok(auditHtml.includes('platform_setting_updated'))
    assert.ok(auditHtml.includes('Append-Only'))

    // 7. Confirmation dialog renders accessible dialog markup
    const dialogHtml = renderToStaticMarkup(
      React.createElement(AdminConfirmDialog, {
        isOpen: true,
        title: 'নিশ্চিত করুন',
        message: 'সতর্কতামূলক পরিবর্তন।',
      })
    )
    assert.ok(dialogHtml.includes('role="alertdialog"'))
    assert.ok(dialogHtml.includes('সতর্কতামূলক পরিবর্তন।'))
  } finally {
    await vite.close()
  }
})
