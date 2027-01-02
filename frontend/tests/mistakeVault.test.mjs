import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createServer } from 'vite'
import { ApiError } from '../src/services/api/apiClient.js'
import {
  getMistakeVaultItemDetail,
  getMistakeVaultItems,
  getMistakeVaultOverview,
  getMistakeVaultReviews,
  getMistakeVaultSubjects,
  submitMistakeVaultReview,
  updateMistakeVaultStatus,
} from '../src/services/api/mistakeVaultService.js'

const sampleItem = {
  id: 'mv-1',
  question_id: 'q-1',
  status: 'active',
  wrong_count: 2,
  skipped_count: 1,
  consecutive_correct: 1,
  mastery_threshold: 2,
  first_added_at: '2026-12-28T10:00:00Z',
  last_attempted_at: '2027-01-01T10:00:00Z',
  last_reviewed_at: '2027-01-01T11:00:00Z',
  mastered_at: null,
  question_is_active: true,
  question: {
    id: 'q-1',
    question_number: 12,
    question_text: 'চর্যাপদ কোন ভাষায় রচিত?',
    subject_id: 'sub-1',
    subject_name: 'Bangla Language & Literature',
    subject_name_bn: 'বাংলা ভাষা ও সাহিত্য',
    topic_id: 'top-1',
    topic_name: 'Ancient Period',
    topic_name_bn: 'প্রাচীন যুগ',
    options: [
      { key: 'A', text: 'প্রাচীন বাংলা' },
      { key: 'B', text: 'সংস্কৃত' },
      { key: 'C', text: 'পালি' },
      { key: 'D', text: 'হিন্দি' },
    ],
  },
}

test('mistakeVaultService hits Mistake Vault endpoints with idempotency and wraps ApiError', async () => {
  const calls = []
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, method: init?.method || 'GET', headers: init?.headers, body: init?.body })
      if (url.includes('/mistake-vault/items/missing')) {
        return new Response(
          JSON.stringify({
            status: 'vault_item_not_found',
            code: 'vault_item_not_found',
            message: 'ভুলের খাতার প্রশ্নটি পাওয়া যায়নি।',
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    await getMistakeVaultOverview()
    await getMistakeVaultSubjects()
    await getMistakeVaultItems({ status: 'active', q: 'চর্যাপদ', subjectId: 'sub-1', page: 1 })
    await getMistakeVaultItemDetail('mv-1', { includeQueue: true, q: 'বাংলা', sort: 'most_wrong' })
    await submitMistakeVaultReview('mv-1', { selectedAnswer: 'A', idempotencyKey: 'key-123' })
    await getMistakeVaultReviews('mv-1', { page: 2, pageSize: 10 })
    await updateMistakeVaultStatus('mv-1', 'archived')

    await assert.rejects(
      () => getMistakeVaultItemDetail('missing'),
      (err) => err instanceof ApiError && err.status === 404 && err.code === 'vault_item_not_found'
    )

    assert.ok(calls[0].url.endsWith('/mistake-vault/overview'))
    assert.ok(calls[1].url.endsWith('/mistake-vault/subjects'))
    assert.ok(calls[2].url.includes('/mistake-vault/items?status=active'))
    assert.ok(calls[3].url.includes('/mistake-vault/items/mv-1?include_queue=true'))
    assert.equal(calls[4].method, 'POST')
    assert.equal(calls[4].headers['X-Idempotency-Key'], 'key-123')
    assert.ok(calls[5].url.endsWith('/mistake-vault/items/mv-1/reviews?page=2&page_size=10'))
    assert.equal(calls[6].method, 'PATCH')
  } finally {
    globalThis.fetch = originalFetch
  }
})

import {
  clearPendingRetryAttempt,
  getOrCreatePendingRetryKey,
  getPendingRetryAttempt,
} from '../src/utils/mistakeVaultStorage.js'

test('mistakeVaultStorage reuses pending key across refresh and clears on confirmation', () => {
  const store = new Map()
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  }

  const key1 = getOrCreatePendingRetryKey('user-1', 'mv-1', 'B', mockStorage)
  assert.ok(key1)
  // Simulates refresh/remount before server response received
  const restored = getPendingRetryAttempt('user-1', 'mv-1', mockStorage)
  assert.equal(restored.key, key1)
  assert.equal(restored.selectedAnswer, 'B')

  // Retrying same answer reuses identical key
  const keyReplay = getOrCreatePendingRetryKey('user-1', 'mv-1', 'B', mockStorage)
  assert.equal(keyReplay, key1)

  // Scoped per user & item
  const otherItemKey = getOrCreatePendingRetryKey('user-1', 'mv-2', 'B', mockStorage)
  assert.notEqual(otherItemKey, key1)

  // Cleared after server confirmation -> next deliberate retry gets fresh key
  clearPendingRetryAttempt('user-1', 'mv-1', mockStorage)
  assert.equal(getPendingRetryAttempt('user-1', 'mv-1', mockStorage), null)
  const keyAfterClear = getOrCreatePendingRetryKey('user-1', 'mv-1', 'B', mockStorage)
  assert.notEqual(keyAfterClear, key1)
})

test('Mistake Vault UI components render stats, tabs, filters, retry, feedback, and history cleanly', async () => {
  const vite = await createServer({
    root: new URL('..', import.meta.url).pathname,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  })

  try {
    const [
      { default: MistakeVaultStats },
      { default: MistakeVaultTabs },
      { default: MistakeVaultFilters },
      { default: MistakeVaultQuestionCard },
      { default: MistakeVaultRetryQuestion },
      { default: MistakeVaultAnswerFeedback },
      { default: MistakeVaultPagination },
      { default: MistakeVaultReviewHistory },
    ] = await Promise.all([
      vite.ssrLoadModule('/src/components/mistake-vault/MistakeVaultStats.jsx'),
      vite.ssrLoadModule('/src/components/mistake-vault/MistakeVaultTabs.jsx'),
      vite.ssrLoadModule('/src/components/mistake-vault/MistakeVaultFilters.jsx'),
      vite.ssrLoadModule('/src/components/mistake-vault/MistakeVaultQuestionCard.jsx'),
      vite.ssrLoadModule('/src/components/mistake-vault/MistakeVaultRetryQuestion.jsx'),
      vite.ssrLoadModule('/src/components/mistake-vault/MistakeVaultAnswerFeedback.jsx'),
      vite.ssrLoadModule('/src/components/mistake-vault/MistakeVaultPagination.jsx'),
      vite.ssrLoadModule('/src/components/mistake-vault/MistakeVaultReviewHistory.jsx'),
    ])

    const statsHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultStats, {
        overview: {
          active_count: 4,
          mastered_count: 2,
          archived_count: 1,
          total_wrong_count: 9,
          total_skipped_count: 3,
          mastery_threshold: 2,
        },
      })
    )
    assert.ok(statsHtml.includes('মোট ভুলের প্রশ্ন'))
    assert.ok(statsHtml.includes('৪টি'))
    assert.ok(statsHtml.includes('২টি'))
    assert.ok(statsHtml.includes('১টি'))
    assert.ok(!statsHtml.includes('৯ বার'))

    const tabsHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultTabs, {
        activeStatus: 'active',
        overview: { active_count: 4, mastered_count: 2, archived_count: 1 },
        onSelectStatus: () => {},
      })
    )
    assert.ok(tabsHtml.includes('চলমান'))
    assert.ok(tabsHtml.includes('আয়ত্তে এসেছে'))
    assert.ok(tabsHtml.includes('আর্কাইভ'))

    const filtersHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultFilters, {
        searchInput: '',
        onSearchInputChange: () => {},
        onSubmitSearch: () => {},
        onClearSearch: () => {},
        subjects: [
          {
            id: 'sub-1',
            name: 'Bangla',
            name_bn: 'বাংলা',
            topics: [{ id: 'top-1', name: 'Grammar', name_bn: 'ব্যাকরণ' }],
          },
        ],
        selectedSubjectId: 'sub-1',
        selectedTopicId: '',
        selectedSort: 'most_wrong',
        onChangeSubject: () => {},
        onChangeTopic: () => {},
        onChangeSort: () => {},
      })
    )
    assert.ok(filtersHtml.includes('প্রশ্ন খুঁজুন...'))
    assert.ok(filtersHtml.includes('বাংলা'))
    assert.ok(!filtersHtml.includes('ব্যাকরণ'))

    const cardHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(MistakeVaultQuestionCard, {
          item: sampleItem,
          onArchive: () => {},
          onRestore: () => {},
        })
      )
    )
    assert.ok(cardHtml.includes('বাংলা ভাষা ও সাহিত্য'))
    assert.ok(!cardHtml.includes('প্রাচীন যুগ'))
    assert.ok(!cardHtml.includes('পরপর সঠিক উত্তর'))
    assert.ok(!cardHtml.includes('চলমান'))
    assert.ok(!cardHtml.includes('ভুল:'))
    assert.ok(cardHtml.includes('আবার চেষ্টা করুন'))
    assert.ok(cardHtml.includes('আর্কাইভ করুন'))

    const paginationHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultPagination, {
        pagination: {
          page: 1,
          page_size: 10,
          total_items: 25,
          total_pages: 3,
          has_prev: false,
          has_next: true,
        },
        onPageChange: () => {},
      })
    )
    assert.ok(paginationHtml.includes('>১<'))
    assert.ok(paginationHtml.includes('>২<'))
    assert.ok(!paginationHtml.includes('>আগের পেজ<'))
    assert.ok(!paginationHtml.includes('>পরের পেজ<'))

    const archivedCardHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(MistakeVaultQuestionCard, {
          item: { ...sampleItem, status: 'archived' },
          onArchive: () => {},
          onRestore: () => {},
        })
      )
    )
    assert.ok(archivedCardHtml.includes('পুনরায় সক্রিয় করুন'))

    const retryHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultRetryQuestion, {
        item: sampleItem,
        selectedOption: 'A',
        onSelectOption: () => {},
        onSubmitAnswer: () => {},
        onSkipQuestion: () => {},
        onGoBack: () => {},
      })
    )
    assert.ok(retryHtml.includes('উত্তর যাচাই করুন'))
    assert.ok(retryHtml.includes('প্রশ্নটি বাদ দিন'))
    assert.ok(!retryHtml.includes('ফিরে যান'))
    assert.ok(!retryHtml.includes('পরপর সঠিক উত্তর'))
    assert.ok(!retryHtml.includes('ব্যাখ্যা:'))

    const inactiveRetryHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultRetryQuestion, {
        item: { ...sampleItem, question_is_active: false },
        onSelectOption: () => {},
        onSubmitAnswer: () => {},
        onSkipQuestion: () => {},
        onGoBack: () => {},
      })
    )
    assert.ok(inactiveRetryHtml.includes('প্রশ্নব্যাংকে সক্রিয় নয়'))

    const feedbackCorrectHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultAnswerFeedback, {
        feedback: {
          result_status: 'correct',
          selected_answer: 'A',
          correct_answer: 'A',
          correct_option_text: 'প্রাচীন বাংলা',
          explanation: 'ব্যাখ্যা টেক্সট।',
          consecutive_correct: 2,
          mastery_threshold: 2,
          status: 'mastered',
        },
        onStartAnotherRetry: () => {},
      })
    )
    assert.ok(feedbackCorrectHtml.includes('সঠিক উত্তর!'))
    assert.ok(feedbackCorrectHtml.includes('সঠিক উত্তর:'))
    assert.ok(!feedbackCorrectHtml.includes('আয়ত্তে এসেছে'))
    assert.ok(!feedbackCorrectHtml.includes('পরপর সঠিক উত্তর'))
    assert.ok(feedbackCorrectHtml.includes('ব্যাখ্যা টেক্সট।'))

    const feedbackWrongHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultAnswerFeedback, {
        feedback: {
          result_status: 'incorrect',
          selected_answer: 'B',
          correct_answer: 'A',
          correct_option_text: 'প্রাচীন বাংলা',
          explanation: 'ব্যাখ্যা টেক্সট।',
          consecutive_correct: 0,
          mastery_threshold: 2,
          status: 'active',
        },
        onStartAnotherRetry: () => {},
      })
    )
    assert.ok(!feedbackWrongHtml.includes('উত্তরটি সঠিক হয়নি'))
    assert.ok(!feedbackWrongHtml.includes('আপনার উত্তর:'))
    assert.ok(feedbackWrongHtml.includes('সঠিক উত্তর:'))
    assert.ok(feedbackWrongHtml.includes('আরেকবার চেষ্টা করুন'))

    const feedbackSkipHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultAnswerFeedback, {
        feedback: {
          result_status: 'unanswered',
          selected_answer: null,
          correct_answer: 'A',
          correct_option_text: 'প্রাচীন বাংলা',
          explanation: null,
          consecutive_correct: 0,
          mastery_threshold: 2,
          status: 'active',
        },
      })
    )
    assert.ok(feedbackSkipHtml.includes('প্রশ্নটি বাদ দেওয়া হয়েছে।'))

    const historyHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultReviewHistory, {
        defaultExpanded: true,
        totalCount: 25,
        hasMore: true,
        onLoadMore: () => {},
        reviews: [
          {
            id: 'rev-1',
            selected_answer: 'A',
            result_status: 'correct',
            reviewed_at: '2027-01-01T12:00:00Z',
          },
          {
            id: 'rev-2',
            selected_answer: null,
            result_status: 'unanswered',
            reviewed_at: '2026-12-30T12:00:00Z',
          },
        ],
      })
    )
    assert.ok(historyHtml.includes('২৫টি'))
    assert.ok(historyHtml.includes('সঠিক'))
    assert.ok(historyHtml.includes('বাদ দেওয়া'))
    assert.ok(historyHtml.includes('আরও ইতিহাস দেখুন'))

    const historyErrorHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultReviewHistory, {
        defaultExpanded: true,
        totalCount: 25,
        hasMore: true,
        loadError: 'নেটওয়ার্ক ত্রুটি',
        onLoadMore: () => {},
        reviews: [
          {
            id: 'rev-1',
            selected_answer: 'A',
            result_status: 'correct',
            reviewed_at: '2027-01-01T12:00:00Z',
          },
        ],
      })
    )
    assert.ok(historyErrorHtml.includes('নেটওয়ার্ক ত্রুটি'))
    assert.ok(historyErrorHtml.includes('আবার চেষ্টা'))

    const archivedRetryHtml = renderToStaticMarkup(
      React.createElement(MistakeVaultRetryQuestion, {
        item: { ...sampleItem, status: 'archived' },
        hasPendingNotice: true,
        onSelectOption: () => {},
        onSubmitAnswer: () => {},
        onSkipQuestion: () => {},
        onRestoreItem: () => {},
        onGoBack: () => {},
      })
    )
    assert.ok(archivedRetryHtml.includes('আর্কাইভ করা আছে'))
    assert.ok(archivedRetryHtml.includes('পুনরায় সক্রিয় করুন'))
    assert.ok(archivedRetryHtml.includes('disabled'))
  } finally {
    await vite.close()
  }
})
