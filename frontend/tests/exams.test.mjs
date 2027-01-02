import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createServer } from 'vite'
import { ApiError } from '../src/services/api/apiClient.js'
import {
  getExamAttempt,
  getExamAttemptQuestions,
  getExamAttemptResult,
  getExamDetails,
  getExamHistory,
  getExamOverview,
  getExamScheduleOccurrence,
  getPastExams,
  getUpcomingExams,
  saveAttemptAnswer,
  searchExams,
  startOrResumeExamAttempt,
  submitExamAttempt,
  toggleAttemptReview,
} from '../src/services/api/examService.js'
import {
  buildExamDetailsPath,
  computeDeadlineRemainingSeconds,
  computeLiveCountdown,
  formatClockTimer,
  formatDhakaDate,
  formatLocalTimeBangla,
  formatMarksRule,
  formatScoreBangla,
} from '../src/utils/examFormat.js'

const sampleQuickCommuteOccurrence = {
  exam_id: 'ex-daily-1',
  code: 'daily-quick-commute',
  slug: 'daily-quick-commute',
  title: 'Daily Quick Commute',
  title_bn: 'দৈনিক কুইক কমিউট',
  description: 'প্রতিদিন রাত ৯:০০টায় দ্রুত অনুশীলনমূলক পরীক্ষা।',
  availability_type: 'daily_scheduled',
  status: 'published',
  occurrence_date: '2027-01-02',
  occurrence_status: 'upcoming',
  occurrence_status_bn: 'আসন্ন',
  start_time_local: '21:00',
  timezone: 'Asia/Dhaka',
  starts_at_utc: '2027-01-02T15:00:00Z',
  ends_at_utc: '2027-01-02T15:30:00Z',
  seconds_until_start: 7200,
  seconds_until_end: 9000,
  is_within_window: false,
  exam_mode: {
    id: 'mode-qc',
    code: 'quick_commute',
    name: 'Quick Commute',
    name_bn: 'কুইক কমিউট',
    target_question_count: 50,
    duration_seconds: 1800,
    duration_minutes: 30,
    correct_marks: 1,
    incorrect_marks: -0.5,
    unanswered_marks: 0,
  },
}

const sampleFullMock = {
  id: 'ex-fm-1',
  code: 'bcs-mock-47',
  slug: 'bcs-full-mock-47',
  title: '47th BCS Full Mock 1',
  title_bn: '৪৭তম বিসিএস পূর্ণাঙ্গ মডেল টেস্ট ১',
  description: 'পূর্ণাঙ্গ সিলেবাস ভিত্তিক ১০০ প্রশ্নের মডেল টেস্ট।',
  availability_type: 'on_demand',
  availability_label_bn: 'যেকোনো সময় অংশগ্রহণ করা যাবে',
  status: 'published',
  published_at: '2027-01-01T10:00:00Z',
  exam_mode: {
    id: 'mode-fm',
    code: 'full_mock',
    name: 'Full Mock',
    name_bn: 'ফুল মক',
    target_question_count: 100,
    duration_seconds: 3600,
    duration_minutes: 60,
    correct_marks: 1,
    incorrect_marks: -0.5,
    unanswered_marks: 0,
  },
}

test('examService calls catalogue and attempt engine routes and wraps ApiError cleanly', async () => {
  const calls = []
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, method: init?.method || 'GET', body: init?.body })
      if (url.includes('/exams/missing-slug')) {
        return new Response(
          JSON.stringify({
            status: 'exam_not_found',
            code: 'exam_not_found',
            message: 'নির্বাচিত পরীক্ষাটি পাওয়া যায়নি।',
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    await getExamOverview()
    await getUpcomingExams({ q: 'কুইক', page: 2, pageSize: 10 })
    await getPastExams({ q: 'মক', page: 1, pageSize: 10 })
    await searchExams({ q: 'BCS', upcomingLimit: 3, pastLimit: 3 })
    await getExamDetails('daily-quick-commute', { date: '2027-01-02' })
    await getExamScheduleOccurrence('daily-quick-commute', { date: '2027-01-02' })
    await startOrResumeExamAttempt('daily-quick-commute', { occurrenceDate: '2027-01-02' })
    await getExamAttempt('att-1')
    await getExamAttemptQuestions('att-1', { page: 2, pageSize: 10 })
    await saveAttemptAnswer('att-1', 'aq-1', null)
    await toggleAttemptReview('att-1', 'aq-1', true)
    await submitExamAttempt('att-1')
    await getExamAttemptResult('att-1')
    await getExamHistory({ page: 1, pageSize: 10 })

    await assert.rejects(
      () => getExamDetails('missing-slug'),
      (err) => err instanceof ApiError && err.status === 404 && err.code === 'exam_not_found'
    )

    assert.ok(calls[0].url.endsWith('/exams/overview'))
    assert.ok(calls[6].method === 'POST' && calls[6].url.endsWith('/exams/daily-quick-commute/attempts'))
    assert.ok(calls[7].url.endsWith('/exam-attempts/att-1'))
    assert.ok(calls[8].url.endsWith('/exam-attempts/att-1/questions?page=2&page_size=10'))
    assert.equal(calls[9].method, 'PUT')
    assert.equal(JSON.parse(calls[9].body).selected_answer, null)
    assert.equal(calls[10].method, 'PATCH')
    assert.equal(JSON.parse(calls[10].body).marked_for_review, true)
    assert.equal(calls[11].method, 'POST')
    assert.ok(calls[12].url.endsWith('/exam-attempts/att-1/result'))
    assert.ok(calls[13].url.endsWith('/exams/history?page=1&page_size=10'))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('examFormat utilities format deadlines, timers, and negative scores accurately', () => {
  assert.ok(formatDhakaDate('2027-01-02').includes('২০২৭'))
  assert.equal(formatLocalTimeBangla('21:00'), 'রাত ৯:০০')
  assert.equal(formatMarksRule({ correct_marks: 1, incorrect_marks: -0.5 }), '+১, ভুল -০.৫')
  assert.equal(formatClockTimer(1805), '৩০:০৫')
  assert.equal(formatClockTimer(3600), '০১:০০:০০')
  assert.equal(formatScoreBangla(-12.5), '-১২.৫')
  assert.equal(formatScoreBangla(31.5), '৩১.৫')

  assert.equal(
    computeDeadlineRemainingSeconds(
      '2027-01-02T15:30:00Z',
      0,
      new Date('2027-01-02T15:10:00Z').getTime()
    ),
    1200
  )

  assert.equal(
    buildExamDetailsPath(sampleQuickCommuteOccurrence),
    '/exams/daily-quick-commute?date=2027-01-02'
  )

  const startedCountdown = computeLiveCountdown(
    {
      startsAtUtc: '2027-01-02T15:00:00Z',
      endsAtUtc: '2027-01-02T15:30:00Z',
    },
    0,
    new Date('2027-01-02T15:10:00Z').getTime()
  )
  assert.equal(startedCountdown.phase, 'started')
  assert.ok(startedCountdown.label.includes('চলমান'))
})

test('exam engine components render start states, timer, palette, modal, and result breakdown cleanly', async () => {
  const vite = await createServer({
    root: new URL('..', import.meta.url).pathname,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  })

  try {
    const [
      { default: ExamStartButton },
      { default: ExamHeader },
      { default: ExamQuestionCard },
      { default: ExamQuestionPalette },
      { default: SubmitConfirmation },
      { default: ExamResultSummary },
      { default: SubjectPerformance },
      { default: TopicPerformance },
      { default: ExamQuestionReview },
      { default: ExamPagination },
      { default: TodaysExamSection },
    ] = await Promise.all([
      vite.ssrLoadModule('/src/components/exams/ExamStartButton.jsx'),
      vite.ssrLoadModule('/src/components/exams/ExamHeader.jsx'),
      vite.ssrLoadModule('/src/components/exams/ExamQuestionCard.jsx'),
      vite.ssrLoadModule('/src/components/exams/ExamQuestionPalette.jsx'),
      vite.ssrLoadModule('/src/components/exams/SubmitConfirmation.jsx'),
      vite.ssrLoadModule('/src/components/exams/ExamResultSummary.jsx'),
      vite.ssrLoadModule('/src/components/exams/SubjectPerformance.jsx'),
      vite.ssrLoadModule('/src/components/exams/TopicPerformance.jsx'),
      vite.ssrLoadModule('/src/components/exams/ExamQuestionReview.jsx'),
      vite.ssrLoadModule('/src/components/exams/ExamPagination.jsx'),
      vite.ssrLoadModule('/src/components/landing/TodaysExamSection.jsx'),
    ])

    // 1. ExamStartButton disabled before daily schedule window & active on Full Mock
    const disabledStartHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(ExamStartButton, {
          isAuthenticated: true,
          exam: sampleQuickCommuteOccurrence,
          occurrence: sampleQuickCommuteOccurrence,
          paperReady: true,
          onStart: () => {},
        })
      )
    )
    assert.ok(disabledStartHtml.includes('disabled'))
    assert.ok(disabledStartHtml.includes('পরীক্ষা শুরু করুন'))

    const readyStartHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(ExamStartButton, {
          isAuthenticated: true,
          exam: sampleFullMock,
          paperReady: true,
          onStart: () => {},
        })
      )
    )
    assert.ok(readyStartHtml.includes('অনুশীলন শুরু করুন'))

    const pastRetryHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(ExamStartButton, {
          isAuthenticated: true,
          exam: sampleQuickCommuteOccurrence,
          occurrence: {
            ...sampleQuickCommuteOccurrence,
            occurrence_status: 'past',
            occurrence_status_bn: 'পূর্ববর্তী পরীক্ষা',
            is_within_window: false,
            is_past_practice: true,
          },
          paperReady: true,
          userContext: { completed_attempt_id: 'att-old-1' },
          onStart: () => {},
        })
      )
    )
    assert.ok(pastRetryHtml.includes('আবার অনুশীলন করুন'))
    assert.ok(pastRetryHtml.includes('সর্বশেষ ফলাফল দেখুন'))
    assert.ok(!pastRetryHtml.includes('disabled=""'))

    // 2. Sticky ExamHeader
    const headerHtml = renderToStaticMarkup(
      React.createElement(ExamHeader, {
        attempt: {
          exam_title_bn: 'দৈনিক কুইক কমিউট',
          expires_at: new Date(Date.now() + 900000).toISOString(),
        },
        answeredCount: 12,
        totalCount: 50,
      })
    )
    assert.ok(headerHtml.includes('উত্তর ১২ / ৫০'))
    assert.ok(headerHtml.includes('জমা দিন'))

    // 3. QuestionCard with selected option + deselection hint + save error retry (no review button or subject tag)
    const cardHtml = renderToStaticMarkup(
      React.createElement(ExamQuestionCard, {
        question: {
          id: 'aq-1',
          position: 1,
          subject_name: 'বাংলা ভাষা ও সাহিত্য',
          question_text: 'চর্যাপদ কে আবিষ্কার করেন?',
          selected_answer: 'B',
          options: [
            { key: 'A', text: 'ড. মুহম্মদ শহীদুল্লাহ' },
            { key: 'B', text: 'হরপ্রসাদ শাস্ত্রী' },
          ],
        },
        saveError: 'নেটওয়ার্ক ত্রুটি',
        onSelectOrDeselect: () => {},
        onRetrySave: () => {},
      })
    )
    assert.ok(cardHtml.includes('নির্বাচিত উত্তর মুছে ফেলতে চাইলে'))
    assert.ok(!cardHtml.includes('পরে দেখব'))
    assert.ok(!cardHtml.includes('বাংলা ভাষা ও সাহিত্য'))
    assert.ok(cardHtml.includes('আবার চেষ্টা'))
    assert.ok(!cardHtml.includes('সঠিক উত্তর'))

    // 4. Palette reflects answered and unanswered states
    const paletteHtml = renderToStaticMarkup(
      React.createElement(ExamQuestionPalette, {
        palette: [
          { id: '1', position: 1, is_answered: false },
          { id: '2', position: 2, is_answered: true },
        ],
        currentPage: 1,
        pageSize: 10,
        onSelectPosition: () => {},
      })
    )
    assert.ok(paletteHtml.includes('উত্তরিত'))
    assert.ok(!paletteHtml.includes('পরে দেখব'))

    // 5. SubmitConfirmation shows summary counts (without marked for review)
    const modalHtml = renderToStaticMarkup(
      React.createElement(SubmitConfirmation, {
        isOpen: true,
        totalQuestions: 50,
        answeredCount: 35,
        unansweredCount: 15,
        onCancel: () => {},
        onConfirm: () => {},
      })
    )
    assert.ok(modalHtml.includes('৫০টি'))
    assert.ok(modalHtml.includes('৩৫টি'))
    assert.ok(modalHtml.includes('১৫টি'))
    assert.ok(!modalHtml.includes('পরে দেখব'))

    // 6. Result summary + collapsible subject/topic analytics + question review box
    const summaryHtml = renderToStaticMarkup(
      React.createElement(ExamResultSummary, {
        result: {
          exam_title_bn: '৪৭তম বিসিএস পূর্ণাঙ্গ মডেল টেস্ট ১',
          started_at: '2027-01-02T15:30:00Z',
          submitted_at: '2027-01-02T16:00:00Z',
          submission_type: 'manual',
          status: 'submitted',
          total_score: 31.5,
          max_marks: 50,
          percentage: 63,
          passed: null,
          actual_question_count: 50,
          correct_count: 35,
          incorrect_count: 7,
          unanswered_count: 8,
          time_used_seconds: 1230,
          exam_mode: { name: 'Full Mock' },
        },
      })
    )
    assert.ok(summaryHtml.includes('৩১.৫'))
    assert.ok(!summaryHtml.includes('৬৩%'))
    assert.ok(!summaryHtml.includes('জমা দেওয়ার সময়'))
    assert.ok(!summaryHtml.includes('মোট প্রশ্ন'))
    assert.ok(!summaryHtml.includes('Full Mock'))
    assert.ok(!summaryHtml.includes('উত্তীর্ণ'))

    const subjCollapsedHtml = renderToStaticMarkup(
      React.createElement(SubjectPerformance, {
        items: [
          {
            name: 'বাংলা ভাষা ও সাহিত্য',
            total_questions: 5,
            correct_count: 4,
            incorrect_count: 1,
            unanswered_count: 0,
            marks_obtained: 3.5,
          },
        ],
      })
    )
    assert.ok(subjCollapsedHtml.includes('বিষয়ভিত্তিক ফলাফল'))
    assert.ok(!subjCollapsedHtml.includes('বাংলা ভাষা ও সাহিত্য'))

    const subjExpandedHtml = renderToStaticMarkup(
      React.createElement(SubjectPerformance, {
        defaultExpanded: true,
        items: [
          {
            name: 'বাংলা ভাষা ও সাহিত্য',
            total_questions: 5,
            correct_count: 4,
            incorrect_count: 1,
            unanswered_count: 0,
            marks_obtained: 3.5,
          },
        ],
      })
    )
    assert.ok(subjExpandedHtml.includes('৩.৫'))

    const topicCollapsedHtml = renderToStaticMarkup(
      React.createElement(TopicPerformance, {
        items: [
          {
            name: 'প্রাচীন যুগ',
            subject_name: 'বাংলা ভাষা ও সাহিত্য',
            total_questions: 2,
            correct_count: 2,
            incorrect_count: 0,
            unanswered_count: 0,
            marks_obtained: 2,
          },
        ],
      })
    )
    assert.ok(topicCollapsedHtml.includes('টপিকভিত্তিক ফলাফল'))
    assert.ok(!topicCollapsedHtml.includes('প্রাচীন যুগ'))

    const reviewHtml = renderToStaticMarkup(
      React.createElement(ExamQuestionReview, {
        questions: [
          {
            id: 'q1',
            position: 1,
            subject_name: 'বাংলা',
            topic_name: 'সাহিত্য',
            question_text: 'গীতাঞ্জলি কত সালে প্রকাশিত হয়?',
            options: [
              { key: 'A', text: '১৯১০' },
              { key: 'B', text: '১৯১৩' },
            ],
            selected_answer: 'B',
            correct_answer: 'A',
            result_status: 'incorrect',
            awarded_marks: -0.5,
            explanation: '১৯১০ সালে প্রকাশিত হয়।',
          },
        ],
      })
    )
    assert.ok(reviewHtml.includes('আপনার উত্তর'))
    assert.ok(reviewHtml.includes('সঠিক উত্তর'))
    assert.ok(reviewHtml.includes('বিষয়:'))
    assert.ok(reviewHtml.includes('টপিক:'))
    assert.ok(!reviewHtml.includes('বাংলা • সাহিত্য'))
    assert.ok(reviewHtml.includes('-০.৫'))

    const landingTodayHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(TodaysExamSection, {
          initialOverview: {
            upcoming_count: 14,
            on_demand_count: 0,
            daily_schedule_enabled: true,
            next_occurrence: sampleQuickCommuteOccurrence,
            server_time_utc: '2027-01-02T13:00:00Z',
          },
        })
      )
    )
    assert.ok(landingTodayHtml.includes('দৈনিক'))
    assert.ok(landingTodayHtml.includes('কুইক কমিউট'))

    const paginationHtml = renderToStaticMarkup(
      React.createElement(ExamPagination, {
        pagination: { page: 1, total_pages: 2, has_prev: false, has_next: true },
        onPageChange: () => {},
      })
    )
    assert.ok(paginationHtml.includes('aria-label="আগের পেজ"'))
    assert.ok(paginationHtml.includes('aria-label="পরের পেজ"'))
    assert.ok(!paginationHtml.includes('<span>আগের পেজ</span>'))
    assert.ok(!paginationHtml.includes('<span>পরের পেজ</span>'))
  } finally {
    await vite.close()
  }
})
