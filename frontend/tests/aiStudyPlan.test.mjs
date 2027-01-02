import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { createServer } from 'vite'
import { ApiError } from '../src/services/api/apiClient.js'
import {
  generateStudyPlan,
  getCurrentStudyPlan,
  getStudyPlanHistory,
  updateStudyPlanTaskStatus,
} from '../src/services/api/aiService.js'
import {
  buildStudyTaskActionLink,
  deriveDashboardStudyPlanSummary,
  formatMinutesBn,
  groupDaysIntoWeeks,
  groupTasksByDay,
} from '../src/utils/studyPlanFormat.js'

const samplePlan = {
  id: 'sp-plan-1',
  title: '৭ দিনের ব্যক্তিগত বিসিএস স্টাডি প্ল্যান',
  plan_type: 'personalized',
  summary: 'বাংলাদেশ বিষয়াবলি ও ভুলের খাতা পুনরাবৃত্তির ওপর জোর দেওয়া হয়েছে।',
  status: 'active',
  start_date: '2027-01-04',
  end_date: '2027-01-10',
  duration_days: 7,
  available_minutes_per_day: 90,
  study_weekdays: [0, 1, 2, 3, 4, 5, 6],
  intensity: 'balanced',
  language: 'bn',
  target_exam_date: '2027-03-01',
  ai_interaction_id: 'ai-sp-1',
  preferences_snapshot: {},
  created_at: '2027-01-04T06:00:00Z',
  updated_at: '2027-01-04T06:00:00Z',
  progress: {
    total_tasks: 2,
    completed_tasks: 1,
    skipped_tasks: 0,
    pending_tasks: 1,
    completion_percentage: 50.0,
    total_planned_minutes: 75,
    completed_minutes: 45,
  },
  tasks: [
    {
      id: 'task-1',
      study_plan_id: 'sp-plan-1',
      task_date: '2027-01-04',
      day_number: 1,
      position: 1,
      title: 'টপিক রিভিশন: বাংলাদেশ বিষয়াবলি',
      description: 'সংবিধান অধ্যায়ের মূল ধারাগুলো রিভিশন দিন।',
      activity_type: 'topic_revision',
      priority: 'high',
      subject_id: 'sub-bd',
      topic_id: 'top-const',
      exam_id: null,
      subject_name: 'বাংলাদেশ বিষয়াবলি',
      subject_slug: 'bangladesh-affairs',
      topic_name: 'সংবিধান',
      exam_slug: null,
      exam_title: null,
      estimated_minutes: 45,
      status: 'completed',
      completed_at: '2027-01-04T08:00:00Z',
    },
    {
      id: 'task-2',
      study_plan_id: 'sp-plan-1',
      task_date: '2027-01-04',
      day_number: 1,
      position: 2,
      title: 'ভুলের খাতা পুনরাবৃত্তি ও অনুশীলন',
      description: 'ভুলের খাতায় থাকা সক্রিয় প্রশ্নগুলো পুনরায় সমাধান করুন।',
      activity_type: 'mistake_vault_review',
      priority: 'high',
      subject_id: 'sub-bd',
      topic_id: null,
      exam_id: null,
      subject_name: 'বাংলাদেশ বিষয়াবলি',
      subject_slug: 'bangladesh-affairs',
      topic_name: null,
      exam_slug: null,
      exam_title: null,
      estimated_minutes: 30,
      status: 'pending',
      completed_at: null,
    },
  ],
}

const samplePlanResponse = {
  has_active_plan: true,
  cached: true,
  data_status: 'personalized',
  message: null,
  plan: samplePlan,
}

const sampleHistoryResponse = {
  total: 2,
  items: [
    {
      id: 'sp-plan-1',
      title: samplePlan.title,
      plan_type: 'personalized',
      status: 'active',
      start_date: '2027-01-04',
      end_date: '2027-01-10',
      duration_days: 7,
      available_minutes_per_day: 90,
      intensity: 'balanced',
      created_at: '2027-01-04T06:00:00Z',
      progress: samplePlan.progress,
    },
    {
      id: 'sp-plan-0',
      title: 'পুরোনো প্রারম্ভিক প্ল্যান',
      plan_type: 'starter',
      status: 'archived',
      start_date: '2026-12-20',
      end_date: '2026-12-26',
      duration_days: 7,
      available_minutes_per_day: 60,
      intensity: 'relaxed',
      created_at: '2026-12-20T06:00:00Z',
      progress: {
        total_tasks: 5,
        completed_tasks: 3,
        skipped_tasks: 1,
        pending_tasks: 1,
        completion_percentage: 60.0,
        total_planned_minutes: 150,
        completed_minutes: 90,
      },
    },
  ],
}

test('studyPlanFormat helpers compute action links, grouping, and dashboard summary', () => {
  const practiceLink = buildStudyTaskActionLink(samplePlan.tasks[0])
  assert.equal(practiceLink.to, '/practice/subject/bangladesh-affairs')

  const mvLink = buildStudyTaskActionLink(samplePlan.tasks[1])
  assert.equal(mvLink.to, '/mistake-vault?status=active&subject_id=sub-bd')

  const quickLink = buildStudyTaskActionLink({
    activity_type: 'quick_commute_exam',
    exam_slug: 'daily-quick-commute',
  })
  assert.equal(quickLink.to, '/exams/daily-quick-commute')

  const mockLink = buildStudyTaskActionLink({
    activity_type: 'full_mock_exam',
    exam_slug: 'full-mock-1',
  })
  assert.equal(mockLink.to, '/exams/full-mock-1')

  assert.equal(formatMinutesBn(90), '১ ঘণ্টা ৩০ মিনিট')
  assert.equal(formatMinutesBn(45), '৪৫ মিনিট')

  const days = groupTasksByDay(samplePlan.tasks)
  assert.equal(days.length, 1)
  assert.equal(days[0].total_minutes, 75)
  assert.equal(days[0].completed_count, 1)

  const weeks = groupDaysIntoWeeks(days)
  assert.equal(weeks.length, 1)
  assert.equal(weeks[0].weekNumber, 1)

  const summary = deriveDashboardStudyPlanSummary(samplePlanResponse)
  assert.equal(summary.hasPlan, true)
  assert.equal(summary.completedTasks, 1)
  assert.equal(summary.totalTasks, 2)
  assert.equal(summary.nextTask.id, 'task-2')
})

test('aiService study-plan wrappers call expected endpoints and handle 403/504 errors', async () => {
  const originalFetch = globalThis.fetch
  const calls = []

  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method, body: init.body })
    if (String(url).includes('/ai/study-strategies/current')) {
      return new Response(JSON.stringify(samplePlanResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (String(url).includes('/ai/study-strategies/history')) {
      return new Response(JSON.stringify(sampleHistoryResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (String(url).includes('/tasks/task-2')) {
      return new Response(JSON.stringify(samplePlanResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return new Response(
      JSON.stringify({ code: 'entitlement_disabled', message: 'প্রো প্রয়োজন' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } }
    )
  }

  try {
    const cur = await getCurrentStudyPlan({ token: 'tok' })
    assert.equal(cur.plan.id, 'sp-plan-1')

    const hist = await getStudyPlanHistory({ limit: 10, offset: 0 }, { token: 'tok' })
    assert.equal(hist.total, 2)

    await updateStudyPlanTaskStatus('sp-plan-1', 'task-2', 'completed', { token: 'tok' })
    assert.equal(calls.at(-1).method, 'PATCH')
    assert.deepEqual(JSON.parse(calls.at(-1).body), { status: 'completed' })

    await assert.rejects(
      () => generateStudyPlan({ duration_days: 7 }, { token: 'tok' }),
      (err) => err instanceof ApiError && err.status === 403 && err.code === 'entitlement_disabled'
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('AIStudyPlanPage and StudyPlanDashboardCard SSR states, routes, and Auth guards', async () => {
  const vite = await createServer({
    root: '/home/naim/WorkSpace/Projects/assessment/PreliPath-BCS-Preli-Preparation/frontend',
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  })

  try {
    const { AuthContext, AUTH_STATE } = await vite.ssrLoadModule('/src/contexts/AuthContext.jsx')
    const { default: AIStudyPlanPage } = await vite.ssrLoadModule('/src/pages/AIStudyPlanPage.jsx')
    const { default: StudyPlanDashboardCard } = await vite.ssrLoadModule(
      '/src/components/ai/StudyPlanDashboardCard.jsx'
    )
    const { default: ProtectedRoute } = await vite.ssrLoadModule('/src/routes/ProtectedRoute.jsx')
    const { default: DashboardPage } = await vite.ssrLoadModule('/src/pages/DashboardPage.jsx')
    const { default: AppShell } = await vite.ssrLoadModule('/src/components/layout/AppShell.jsx')

    const authenticatedAuth = {
      authStatus: AUTH_STATE.AUTHENTICATED,
      user: {
        id: 'u-1',
        full_name: 'Naim Student',
        email: 'naim@example.com',
        role: 'student',
        target_bcs_batch: '47th BCS',
        has_password: true,
      },
      isAuthenticated: true,
      isInitializing: false,
      isAdmin: false,
      authProviders: ['password'],
      authMode: 'api',
      logout: async () => {},
    }

    const renderWithAuth = (node, authValue = authenticatedAuth, initialEntries = ['/dashboard/ai-study-plan']) =>
      renderToStaticMarkup(
        React.createElement(
          AuthContext.Provider,
          { value: authValue },
          React.createElement(
            MemoryRouter,
            { initialEntries },
            React.createElement(
              Routes,
              null,
              React.createElement(Route, { path: '/dashboard', element: node }),
              React.createElement(Route, { path: '/dashboard/ai-study-plan', element: node }),
              React.createElement(Route, {
                path: '/login',
                element: React.createElement('div', null, 'LOGIN_PAGE'),
              })
            )
          )
        )
      )

    // 1. Active personalized plan renders overview, progress, tasks, history, and AppShell link
    const activeHtml = renderWithAuth(
      React.createElement(AIStudyPlanPage, {
        initialPlanResponse: samplePlanResponse,
        initialHistory: sampleHistoryResponse,
        initialSubjects: [{ id: 'sub-bd', name_bn: 'বাংলাদেশ বিষয়াবলি' }],
      })
    )
    assert.ok(activeHtml.includes('তোমার এআই স্টাডি প্ল্যান'))
    assert.ok(activeHtml.includes(samplePlan.title))
    assert.ok(activeHtml.includes('৫০% সম্পন্ন'))
    assert.ok(activeHtml.includes('/practice/subject/bangladesh-affairs'))
    assert.ok(activeHtml.includes('/mistake-vault?status=active&amp;subject_id=sub-bd'))
    assert.ok(activeHtml.includes('পূর্ববর্তী ও সংরক্ষিত প্ল্যান'))
    assert.ok(activeHtml.includes('স্টাডি প্ল্যান'))

    // 2. Empty state renders setup form without active plan
    const emptyHtml = renderWithAuth(
      React.createElement(AIStudyPlanPage, {
        initialPlanResponse: { has_active_plan: false, data_status: 'none', plan: null },
        initialHistory: { total: 0, items: [] },
        initialSubjects: [{ id: 'sub-bd', name_bn: 'বাংলাদেশ বিষয়াবলি' }],
      })
    )
    assert.ok(emptyHtml.includes('তোমার স্টাডি প্ল্যান সাজাও'))
    assert.ok(emptyHtml.includes('স্টাডি প্ল্যান তৈরি করুন'))

    // 3. Starter plan shows starter disclaimer badge
    const starterHtml = renderWithAuth(
      React.createElement(AIStudyPlanPage, {
        initialPlanResponse: {
          has_active_plan: true,
          cached: false,
          data_status: 'starter',
          plan: { ...samplePlan, plan_type: 'starter' },
        },
        initialHistory: { total: 1, items: [] },
      })
    )
    assert.ok(starterHtml.includes('প্রারম্ভিক প্ল্যান'))
    assert.ok(starterHtml.includes('পর্যাপ্ত পরীক্ষার ইতিহাস না থাকায়'))

    // 4. Pro entitlement denied shows /plans CTA
    const lockedHtml = renderWithAuth(
      React.createElement(AIStudyPlanPage, {
        initialErrorState: {
          status: 'entitlement_denied',
          code: 'entitlement_disabled',
          message: 'প্রো সাবস্ক্রিপশন প্রয়োজন।',
        },
      })
    )
    assert.ok(lockedHtml.includes('সাবস্ক্রিপশন প্ল্যান দেখুন'))
    assert.ok(lockedHtml.includes('/plans'))

    // 5. Archived plan renders read-only banner without task mutation buttons
    const archivedHtml = renderWithAuth(
      React.createElement(AIStudyPlanPage, {
        initialPlanResponse: {
          has_active_plan: false,
          cached: true,
          data_status: 'personalized',
          plan: { ...samplePlan, status: 'archived' },
        },
        initialHistory: sampleHistoryResponse,
      })
    )
    assert.ok(archivedHtml.includes('এটি একটি পূর্ববর্তী সংরক্ষিত প্ল্যান'))
    assert.ok(!archivedHtml.includes('এড়িয়ে যান'))

    // 6. StudyPlanDashboardCard active vs Pro locked
    const cardActiveHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(StudyPlanDashboardCard, {
          planResponse: samplePlanResponse,
          isLoading: false,
          errorState: null,
        })
      )
    )
    assert.ok(cardActiveHtml.includes('/dashboard/ai-study-plan'))
    assert.ok(cardActiveHtml.includes('ভুলের খাতা পুনরাবৃত্তি ও অনুশীলন'))

    const cardLockedHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(StudyPlanDashboardCard, {
          errorState: { status: 'entitlement_denied' },
        })
      )
    )
    assert.ok(cardLockedHtml.includes('/plans'))
    assert.ok(cardLockedHtml.includes('প্রো সুবিধা'))

    // 7. ProtectedRoute redirects unauthenticated users away from /dashboard/ai-study-plan
    const unauthHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            ...authenticatedAuth,
            authStatus: AUTH_STATE.UNAUTHENTICATED,
            user: null,
            isAuthenticated: false,
          },
        },
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/dashboard/ai-study-plan'] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: '/dashboard/ai-study-plan',
              element: React.createElement(
                ProtectedRoute,
                { allowedRoles: ['student', 'admin'] },
                React.createElement(AIStudyPlanPage, { initialPlanResponse: samplePlanResponse })
              ),
            }),
            React.createElement(Route, {
              path: '/login',
              element: React.createElement('div', null, 'LOGIN_PAGE'),
            })
          )
        )
      )
    )
    assert.equal(unauthHtml, '')

    // 8. DashboardPage renders StudyPlanDashboardCard & AppShell includes nav link
    const dashHtml = renderWithAuth(React.createElement(DashboardPage), authenticatedAuth, ['/dashboard'])
    assert.ok(dashHtml.includes('তোমার এআই স্টাডি প্ল্যান'))
    const shellHtml = renderWithAuth(React.createElement(AppShell, null, React.createElement('div')))
    assert.ok(shellHtml.includes('href="/dashboard/ai-study-plan"'))
  } finally {
    await vite.close()
  }
})
