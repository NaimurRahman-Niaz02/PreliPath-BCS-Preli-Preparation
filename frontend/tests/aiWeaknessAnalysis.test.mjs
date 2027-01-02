import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { createServer } from 'vite'
import { ApiError } from '../src/services/api/apiClient.js'
import {
  generateWeaknessAnalysis,
  getLatestWeaknessAnalysis,
} from '../src/services/api/aiService.js'
import {
  buildMistakeVaultFilterUrl,
  buildPracticeSubjectUrl,
  deriveDashboardWeaknessSummary,
  formatDeltaPointsBn,
  formatPercentBn,
} from '../src/utils/weaknessAnalysisFormat.js'

const sampleWeaknessReport = {
  has_saved_analysis: true,
  interaction_id: 'wa-int-1',
  period: 'last_30_days',
  generated_at: '2027-01-02T03:00:00Z',
  cached: true,
  is_stale: false,
  has_sufficient_data: true,
  data_status: 'ready',
  message: null,
  statistics: {
    period: 'last_30_days',
    timezone: 'Asia/Dhaka',
    min_sample_size: 5,
    total_exams: 3,
    total_questions: 30,
    answered_questions: 24,
    correct: 14,
    incorrect: 10,
    unanswered: 6,
    accuracy: 58.33,
    coverage: 80.0,
    unanswered_rate: 20.0,
    previous_accuracy: 50.0,
    accuracy_delta_pp: 8.33,
    trend_status: 'improving',
    mistake_vault_summary: {
      active_items: 4,
      mastered_items: 2,
      archived_items: 0,
      total_tracked_items: 6,
      cumulative_wrong_count: 11,
      cumulative_skipped_count: 3,
      multi_retry_items: 2,
      reviews_in_period: 5,
      correct_retries_in_period: 4,
      incorrect_retries_in_period: 1,
      skipped_retries_in_period: 0,
    },
    subjects: [
      {
        subject_id: 'sub-bd',
        subject_name: 'বাংলাদেশ বিষয়াবলি',
        subject_slug: 'bangladesh-affairs',
        total_questions: 20,
        answered_questions: 18,
        correct: 8,
        incorrect: 10,
        unanswered: 2,
        accuracy: 44.44,
        coverage: 90.0,
        unanswered_rate: 10.0,
        sample_sufficient: true,
        classification: 'weak',
        previous_accuracy: 52.0,
        accuracy_delta_pp: -7.56,
        trend_status: 'declining',
        active_mistakes: 3,
        mastered_mistakes: 1,
        recurring_wrong_count: 9,
        recurring_skipped_count: 2,
      },
      {
        subject_id: 'sub-bn',
        subject_name: 'বাংলা ভাষা ও সাহিত্য',
        subject_slug: 'bangla-language-and-literature',
        total_questions: 10,
        answered_questions: 3,
        correct: 2,
        incorrect: 1,
        unanswered: 7,
        accuracy: 66.67,
        coverage: 30.0,
        unanswered_rate: 70.0,
        sample_sufficient: false,
        classification: 'insufficient_data',
        previous_accuracy: null,
        accuracy_delta_pp: null,
        trend_status: 'insufficient_history',
        active_mistakes: 1,
        mastered_mistakes: 1,
        recurring_wrong_count: 2,
        recurring_skipped_count: 1,
      },
    ],
    topics: [
      {
        topic_id: 'top-const',
        subject_id: 'sub-bd',
        subject_name: 'বাংলাদেশ বিষয়াবলি',
        subject_slug: 'bangladesh-affairs',
        topic_name: 'বাংলাদেশের সংবিধান',
        total_questions: 10,
        answered_questions: 10,
        correct: 4,
        incorrect: 6,
        unanswered: 0,
        accuracy: 40.0,
        coverage: 100.0,
        unanswered_rate: 0.0,
        sample_sufficient: true,
        classification: 'weak',
        previous_accuracy: null,
        accuracy_delta_pp: null,
        trend_status: 'insufficient_history',
        recurring_mistakes: 3,
        active_mistakes: 2,
        mastered_mistakes: 1,
        recurring_wrong_count: 5,
        recurring_skipped_count: 0,
      },
    ],
  },
  analysis: {
    summary: 'বাংলাদেশ বিষয়াবলিতে অতিরিক্ত মনোযোগ দেওয়া প্রয়োজন।',
    subject_analyses: [
      {
        subject_id: 'sub-bd',
        classification: 'weak',
        explanation: 'সংবিধান অংশে ভুল বেশি হচ্ছে।',
        weak_topics: [
          {
            topic_id: 'top-const',
            explanation: 'সংবিধানের অনুচ্ছেদ সম্পর্কিত প্রশ্নে ভুল হচ্ছে।',
            recommendation: 'সংবিধানের মৌলিক অনুচ্ছেদগুলো অনুশীলন করুন।',
          },
        ],
      },
    ],
    recurring_patterns: [
      {
        pattern_type: 'repeated_wrong',
        subject_id: 'sub-bd',
        topic_id: 'top-const',
        explanation: 'ভুলের খাতায় ৯ বার একই ধরনের ভুল পুনরাবৃত্ত হয়েছে।',
        recommendation: 'ভুলের খাতার সক্রিয় প্রশ্নগুলো সমাধান করুন।',
      },
    ],
    recommendations: [
      {
        subject_id: 'sub-bd',
        topic_id: 'top-const',
        priority: 'high',
        action: 'প্রথমে বাংলাদেশের সংবিধান অধ্যায়টি পুনরালোচনা করুন',
        reason: 'এই টপিকে সঠিকতার হার ৪০% এবং একাধিক সক্রিয় ভুল রয়েছে।',
      },
    ],
  },
}

test('aiService weakness-analysis helpers call expected endpoints and build valid navigation links', async () => {
  const calls = []
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, method: init?.method || 'GET', body: init?.body })
      if (url.includes('period=last_7_days')) {
        return new Response(
          JSON.stringify({
            status: 'entitlement_disabled',
            code: 'entitlement_disabled',
            message: 'আপগ্রেড প্রয়োজন।',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response(JSON.stringify(sampleWeaknessReport), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const latestRes = await getLatestWeaknessAnalysis('last_30_days')
    assert.equal(latestRes.interaction_id, 'wa-int-1')
    assert.ok(calls[0].url.endsWith('/ai/weakness-analysis/latest?period=last_30_days'))
    assert.equal(calls[0].method, 'GET')

    const genRes = await generateWeaknessAnalysis({
      period: 'last_90_days',
      language: 'bn',
      force_refresh: true,
    })
    assert.equal(genRes.period, 'last_30_days')
    assert.equal(calls[1].method, 'POST')
    assert.ok(calls[1].url.endsWith('/ai/weakness-analysis'))
    assert.deepEqual(JSON.parse(calls[1].body), {
      period: 'last_90_days',
      language: 'bn',
      force_refresh: true,
    })

    await assert.rejects(
      () => getLatestWeaknessAnalysis('last_7_days'),
      (err) => err instanceof ApiError && err.status === 403 && err.code === 'entitlement_disabled'
    )
  } finally {
    globalThis.fetch = originalFetch
  }

  assert.equal(
    buildPracticeSubjectUrl('bangladesh-affairs'),
    '/practice/subject/bangladesh-affairs'
  )
  assert.equal(buildPracticeSubjectUrl(null), '/practice')
  assert.equal(
    buildMistakeVaultFilterUrl({ subjectId: 'sub-bd', topicId: 'top-const' }),
    '/mistake-vault?status=active&subject_id=sub-bd&topic_id=top-const'
  )
  assert.equal(formatPercentBn(58.33), '৫৮.৩%')
  assert.equal(formatDeltaPointsBn(8.3), '+৮.৩ পয়েন্ট')

  const dashSummary = deriveDashboardWeaknessSummary(sampleWeaknessReport)
  assert.equal(dashSummary.weakCount, 1)
  assert.equal(dashSummary.topFocusName, 'বাংলাদেশ বিষয়াবলি')
  assert.equal(dashSummary.hasSavedAnalysis, true)
})

test('AIAnalysisPage, Dashboard summary card, and ProtectedRoute render weakness states cleanly', async () => {
  const vite = await createServer({
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  })

  try {
    const [
      { AuthContext, AUTH_STATE },
      { default: AIAnalysisPage },
      { default: WeaknessDashboardCard },
      { default: ProtectedRoute },
    ] = await Promise.all([
      vite.ssrLoadModule('/src/contexts/AuthContext.jsx'),
      vite.ssrLoadModule('/src/pages/AIAnalysisPage.jsx'),
      vite.ssrLoadModule('/src/components/ai/WeaknessDashboardCard.jsx'),
      vite.ssrLoadModule('/src/routes/ProtectedRoute.jsx'),
    ])

    const authValue = {
      authStatus: AUTH_STATE.AUTHENTICATED,
      isAuthenticated: true,
      isInitializing: false,
      isAdmin: false,
      user: {
        id: 'u-1',
        full_name: 'Student',
        email: 's@example.com',
        role: 'student',
      },
      authProviders: ['email'],
      logout: async () => {},
    }

    // 1. AIAnalysisPage renders heading, periods, and initial skeleton cleanly
    const pageHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        { value: authValue },
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/ai-analysis'] },
          React.createElement(AIAnalysisPage)
        )
      )
    )
    assert.ok(pageHtml.includes('তোমার প্রস্তুতির বিশ্লেষণ'))
    assert.ok(pageHtml.includes('গত ৭ দিন'))
    assert.ok(pageHtml.includes('গত ৩০ দিন'))
    assert.ok(pageHtml.includes('গত ৯০ দিন'))
    assert.ok(pageHtml.includes('সব সময়'))

    // 2. Dashboard summary card renders real saved analysis, empty state, and Pro upgrade state
    const dashSavedHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(WeaknessDashboardCard, {
          latestData: sampleWeaknessReport,
          isLoading: false,
        })
      )
    )
    assert.ok(dashSavedHtml.includes('তোমার প্রস্তুতির বিশ্লেষণ'))
    assert.ok(dashSavedHtml.includes('দুর্বল বিষয়: ১টি'))
    assert.ok(dashSavedHtml.includes('বাংলাদেশ বিষয়াবলি'))
    assert.ok(dashSavedHtml.includes('/ai-analysis'))
    assert.ok(dashSavedHtml.includes('সম্পূর্ণ বিশ্লেষণ দেখুন'))

    const dashEmptyHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(WeaknessDashboardCard, {
          latestData: {
            has_saved_analysis: false,
            statistics: { total_exams: 0 },
          },
          isLoading: false,
        })
      )
    )
    assert.ok(dashEmptyHtml.includes('এখনো কোনো সংরক্ষিত AI দুর্বলতা বিশ্লেষণ নেই'))

    const dashFreeDeniedHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(WeaknessDashboardCard, {
          errorState: { status: 'entitlement_denied', message: 'আপগ্রেড করুন' },
          isLoading: false,
        })
      )
    )
    assert.ok(dashFreeDeniedHtml.includes('প্রো সুবিধা'))
    assert.ok(dashFreeDeniedHtml.includes('/plans'))

    // 3. Anonymous users are blocked from /ai-analysis by ProtectedRoute
    const anonAuthValue = {
      ...authValue,
      authStatus: AUTH_STATE.UNAUTHENTICATED,
      isAuthenticated: false,
      user: null,
    }
    const protectedHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        { value: anonAuthValue },
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/ai-analysis'] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: '/ai-analysis',
              element: React.createElement(
                ProtectedRoute,
                { allowedRoles: ['student', 'admin'] },
                React.createElement('div', null, 'Protected AI Page')
              ),
            }),
            React.createElement(Route, {
              path: '/login',
              element: React.createElement('div', null, 'Login Redirected'),
            })
          )
        )
      )
    )
    assert.ok(!protectedHtml.includes('Protected AI Page'))
    assert.equal(protectedHtml, '')

    const authedRouteHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            ...authValue,
            hasRole: (roles) => roles.includes('student'),
          },
        },
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/ai-analysis'] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: '/ai-analysis',
              element: React.createElement(
                ProtectedRoute,
                { allowedRoles: ['student', 'admin'] },
                React.createElement('div', null, 'Protected AI Page')
              ),
            })
          )
        )
      )
    )
    assert.ok(authedRouteHtml.includes('Protected AI Page'))

    // 4. AIAnalysisPage renders full report sections (stats, subject cards, topic cards, mistake patterns, recommendations, cache badge)
    const fullPageHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        { value: authValue },
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/ai-analysis'] },
          React.createElement(AIAnalysisPage, {
            initialReport: sampleWeaknessReport,
          })
        )
      )
    )
    assert.ok(fullPageHtml.includes('৫৮.৩%'))
    assert.ok(fullPageHtml.includes('৮০%'))
    assert.ok(fullPageHtml.includes('সংরক্ষিত বিশ্লেষণ (ক্যাশ)'))
    assert.ok(fullPageHtml.includes('বিশ্লেষণ হালনাগাদ করুন'))
    assert.ok(!fullPageHtml.includes('তোমার পরীক্ষার ফলাফল ও ভুলের খাতা বিশ্লেষণ করে দুর্বল বিষয়গুলো চিহ্নিত করো।'))
    assert.ok(!fullPageHtml.includes('(পোস্টগ্রেএসকিউএল তথ্য)'))
    assert.ok(!fullPageHtml.includes('(Accuracy)'))
    assert.ok(!fullPageHtml.includes('(Coverage)'))
    assert.ok(!fullPageHtml.includes('দ্রষ্টব্য:'))
    assert.ok(fullPageHtml.includes('বাংলাদেশ বিষয়াবলি'))
    assert.ok(fullPageHtml.includes('বাংলাদেশের সংবিধান'))
    assert.ok(fullPageHtml.includes('পর্যাপ্ত তথ্য নেই'))
    assert.ok(fullPageHtml.includes('বারবার ভুল হচ্ছে'))
    assert.ok(fullPageHtml.includes('/practice/subject/bangladesh-affairs'))
    assert.ok(fullPageHtml.includes('/mistake-vault?status=active&amp;subject_id=sub-bd&amp;topic_id=top-const'))

    const statsOnlyHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        { value: authValue },
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/ai-analysis'] },
          React.createElement(AIAnalysisPage, {
            initialReport: {
              ...sampleWeaknessReport,
              has_saved_analysis: false,
              analysis: null,
            },
          })
        )
      )
    )
    assert.ok(statsOnlyHtml.includes('AI বিশ্লেষণ তৈরি করুন'))
    assert.ok(!statsOnlyHtml.includes('এই সময়সীমার পরিসংখ্যান প্রস্তুত রয়েছে।'))

    // 5. AIAnalysisPage renders insufficient-data state, error+retry state, and entitlement state
    const noExamsHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        { value: authValue },
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/ai-analysis'] },
          React.createElement(AIAnalysisPage, {
            initialReport: {
              has_sufficient_data: false,
              data_status: 'no_completed_exams',
              message: 'প্রথমে একটি পরীক্ষা সম্পন্ন করুন।',
              statistics: {
                total_exams: 0,
                total_questions: 0,
                subjects: [],
                topics: [],
                mistake_vault_summary: {},
              },
              analysis: null,
            },
          })
        )
      )
    )
    assert.ok(noExamsHtml.includes('পর্যাপ্ত পরীক্ষার তথ্য পাওয়া যায়নি'))
    assert.ok(noExamsHtml.includes('/exams'))

    const errHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        { value: authValue },
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/ai-analysis'] },
          React.createElement(AIAnalysisPage, {
            initialReport: sampleWeaknessReport,
            initialErrorState: { status: 'error', message: 'সাময়িক ত্রুটি হয়েছে।' },
          })
        )
      )
    )
    assert.ok(errHtml.includes('সাময়িক ত্রুটি হয়েছে।'))
    assert.ok(errHtml.includes('আবার চেষ্টা করুন'))

    const deniedPageHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        { value: authValue },
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/ai-analysis'] },
          React.createElement(AIAnalysisPage, {
            initialErrorState: { status: 'entitlement_denied', message: 'সাবস্ক্রিপশন আপডেট করুন।' },
          })
        )
      )
    )
    assert.ok(deniedPageHtml.includes('সাবস্ক্রিপশন আপগ্রেড প্রয়োজন'))
    assert.ok(deniedPageHtml.includes('/plans'))
  } finally {
    await vite.close()
  }
})
