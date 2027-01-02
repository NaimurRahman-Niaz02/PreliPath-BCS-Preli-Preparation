import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createServer } from 'vite'
import { ApiError } from '../src/services/api/apiClient.js'
import {
  checkPracticeQuestion,
  getPracticeOverview,
  getPracticeSubjects,
  getSubjectQuestions,
  revealPracticeQuestionAnswer,
} from '../src/services/api/practiceService.js'
import {
  filterSubjectsByQuery,
  getBengaliOptionLabel,
  parsePositiveQuestionNumber,
  toBanglaDigits,
  toEnglishDigits,
} from '../src/utils/practiceFormat.js'
import {
  clearReadingPosition,
  getReadingFontSize,
  getReadingPosition,
  saveReadingFontSize,
  saveReadingPosition,
} from '../src/utils/readingPosition.js'

const sampleSubjects = [
  {
    id: 'sub-1',
    name: 'Bangla Language & Literature',
    name_bn: 'বাংলা ভাষা ও সাহিত্য',
    slug: 'bangla-language-and-literature',
    display_order: 1,
    topic_count: 3,
    question_count: 5,
  },
  {
    id: 'sub-2',
    name: 'English Language & Literature',
    name_bn: 'ইংরেজি ভাষা ও সাহিত্য',
    slug: 'english-language-and-literature',
    display_order: 2,
    topic_count: 2,
    question_count: 5,
  },
]

test('practiceService hits stateless reading/check/answer routes and wraps ApiError', async () => {
  const calls = []
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, method: init?.method || 'GET', body: init?.body })
      if (url.includes('question_number=999')) {
        return new Response(
          JSON.stringify({
            status: 'question_number_not_found',
            code: 'question_number_not_found',
            message: 'এই বিষয়ে 999 নম্বর প্রশ্নটি পাওয়া যায়নি।',
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    await getPracticeOverview()
    await getPracticeSubjects()
    await getSubjectQuestions('bangla-language-and-literature', { page: 2, pageSize: 10 })
    await getSubjectQuestions('bangla-language-and-literature', { questionNumber: 12 })
    await checkPracticeQuestion('q-1', {
      selectedOption: 'B',
      subjectIdentifier: 'bangla-language-and-literature',
    })
    await revealPracticeQuestionAnswer('q-1', {
      subjectIdentifier: 'bangla-language-and-literature',
    })

    await assert.rejects(
      () =>
        getSubjectQuestions('bangla-language-and-literature', {
          questionNumber: 999,
        }),
      (err) => err instanceof ApiError && err.status === 404 && err.code === 'question_number_not_found'
    )

    assert.ok(calls[0].url.endsWith('/practice/overview'))
    assert.ok(calls[1].url.endsWith('/practice/subjects'))
    assert.ok(calls[2].url.includes('/practice/subjects/bangla-language-and-literature/questions?page=2&page_size=10'))
    assert.ok(calls[3].url.includes('question_number=12&page_size=10'))
    assert.equal(calls[4].method, 'POST')
    assert.ok(calls[4].url.endsWith('/practice/questions/q-1/check'))
    assert.ok(calls[5].url.endsWith('/practice/questions/q-1/answer?subject_identifier=bangla-language-and-literature'))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('practiceFormat utilities convert Bengali/English digits and filter subjects', () => {
  assert.equal(toBanglaDigits(150), '১৫০')
  assert.equal(toEnglishDigits('৮১'), '81')
  assert.equal(getBengaliOptionLabel('A'), 'ক')
  assert.equal(getBengaliOptionLabel('d'), 'ঘ')

  assert.deepEqual(parsePositiveQuestionNumber('৮১'), {
    valid: true,
    number: 81,
    error: null,
  })
  assert.deepEqual(parsePositiveQuestionNumber('42'), {
    valid: true,
    number: 42,
    error: null,
  })
  assert.equal(parsePositiveQuestionNumber('0').valid, false)
  assert.equal(parsePositiveQuestionNumber('abc').valid, false)

  assert.equal(filterSubjectsByQuery(sampleSubjects, 'বাংলা').length, 1)
  assert.equal(filterSubjectsByQuery(sampleSubjects, 'english').length, 1)
  assert.equal(filterSubjectsByQuery(sampleSubjects, 'xyz').length, 0)
  assert.equal(filterSubjectsByQuery(sampleSubjects, '').length, 2)
})

test('readingPosition helper persists last-read state and font size in storage', () => {
  const store = new Map()
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  }

  assert.equal(getReadingPosition('bangla-language-and-literature', mockStorage), null)
  saveReadingPosition(
    'bangla-language-and-literature',
    { page: 2, lastQuestionNumber: 14, rangeStart: 11, rangeEnd: 20 },
    mockStorage
  )
  const restored = getReadingPosition('bangla-language-and-literature', mockStorage)
  assert.equal(restored.page, 2)
  assert.equal(restored.lastQuestionNumber, 14)

  clearReadingPosition('bangla-language-and-literature', mockStorage)
  assert.equal(getReadingPosition('bangla-language-and-literature', mockStorage), null)

  assert.equal(getReadingFontSize(mockStorage), 'normal')
  saveReadingFontSize('large', mockStorage)
  assert.equal(getReadingFontSize(mockStorage), 'large')
})

test('redesigned Anushilon components render Bangla reading UI cleanly', async () => {
  const vite = await createServer({
    root: new URL('..', import.meta.url).pathname,
    server: { middlewareMode: true },
    appType: 'custom',
  })

  try {
    const [
      { default: PracticeStatsBox },
      { default: SubjectSearchBar },
      { default: SubjectCardsGrid },
      { default: QuestionNumberSearch },
      { default: ResumeReadingBanner },
      { default: PracticeQuestionCard },
      { default: PracticePagination },
    ] = await Promise.all([
      vite.ssrLoadModule('/src/components/practice/PracticeStatsBox.jsx'),
      vite.ssrLoadModule('/src/components/practice/SubjectSearchBar.jsx'),
      vite.ssrLoadModule('/src/components/practice/SubjectCardsGrid.jsx'),
      vite.ssrLoadModule('/src/components/practice/QuestionNumberSearch.jsx'),
      vite.ssrLoadModule('/src/components/practice/ResumeReadingBanner.jsx'),
      vite.ssrLoadModule('/src/components/practice/PracticeQuestionCard.jsx'),
      vite.ssrLoadModule('/src/components/practice/PracticePagination.jsx'),
    ])

    const statsHtml = renderToStaticMarkup(
      React.createElement(PracticeStatsBox, {
        overview: {
          total_questions: 50,
          total_subjects: 10,
          total_topics: 31,
          questions_per_page: 10,
        },
      })
    )
    assert.ok(statsHtml.includes('মোট প্রশ্ন'))
    assert.ok(statsHtml.includes('৫০টি'))
    assert.ok(statsHtml.includes('১০টি প্রশ্ন'))

    const searchHtml = renderToStaticMarkup(
      React.createElement(SubjectSearchBar, { value: 'বাংলা', onChange: () => {} })
    )
    assert.ok(searchHtml.includes('বিষয় খুঁজুন...'))
    assert.ok(searchHtml.includes('type="text"'))
    assert.ok(!searchHtml.includes('type="search"'))

    const gridHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(SubjectCardsGrid, { subjects: sampleSubjects })
      )
    )
    assert.ok(gridHtml.includes('/practice/subject/bangla-language-and-literature'))
    assert.ok(gridHtml.includes('বাংলা ভাষা ও সাহিত্য'))
    assert.ok(gridHtml.includes('৫টি প্রশ্ন'))

    const emptyGridHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(SubjectCardsGrid, {
          subjects: [],
          searchQuery: 'অজানা',
          onClearSearch: () => {},
        })
      )
    )
    assert.ok(emptyGridHtml.includes('কোনো বিষয় পাওয়া যায়নি'))

    const numSearchHtml = renderToStaticMarkup(
      React.createElement(QuestionNumberSearch, {
        value: '',
        onChange: () => {},
        onSubmit: () => {},
      })
    )
    assert.ok(numSearchHtml.includes('প্রশ্ন নম্বর লিখুন (যেমন: ৮১)'))
    assert.ok(!numSearchHtml.includes('সরাসরি যেতে পারবেন'))

    const resumeHtml = renderToStaticMarkup(
      React.createElement(ResumeReadingBanner, {
        savedPosition: { page: 9, lastQuestionNumber: 81 },
        onResume: () => {},
        onDismiss: () => {},
      })
    )
    assert.ok(resumeHtml.includes('#৮১'))
    assert.ok(resumeHtml.includes('এখান থেকে পড়ুন'))

    const cardWrongOnlyHtml = renderToStaticMarkup(
      React.createElement(PracticeQuestionCard, {
        question: {
          id: 'q-1',
          question_number: 4,
          question_text: 'চর্যাপদ কোন ভাষায় রচিত?',
          topic_name_bn: 'বাংলা সাহিত্য',
          options: [
            { key: 'A', text: 'প্রাচীন বাংলা' },
            { key: 'B', text: 'সংস্কৃত' },
            { key: 'C', text: 'পাল' },
            { key: 'D', text: 'হিন্দি' },
          ],
        },
        optionStatuses: { B: 'incorrect' },
        isAnswerExpanded: false,
        onCheckOption: () => {},
        onToggleAnswer: () => {},
      })
    )
    assert.ok(!cardWrongOnlyHtml.includes('ভুল উত্তর'))
    assert.ok(!cardWrongOnlyHtml.includes('সঠিক উত্তর নির্বাচিত'))
    assert.ok(cardWrongOnlyHtml.includes('উত্তর দেখুন'))
    assert.ok(!cardWrongOnlyHtml.includes('সঠিক উত্তর:'))

    const cardRevealedHtml = renderToStaticMarkup(
      React.createElement(PracticeQuestionCard, {
        question: {
          id: 'q-1',
          question_number: 4,
          question_text: 'চর্যাপদ কোন ভাষায় রচিত?',
          options: [
            { key: 'A', text: 'প্রাচীন বাংলা' },
            { key: 'B', text: 'সংস্কৃত' },
          ],
        },
        revealedAnswer: {
          correct_option: 'A',
          correct_option_text: 'প্রাচীন বাংলা',
          explanation: 'চর্যাপদ বাংলা সাহিত্যের প্রাচীনতম নিদর্শন।',
        },
        isAnswerExpanded: true,
        onCheckOption: () => {},
        onToggleAnswer: () => {},
      })
    )
    assert.ok(cardRevealedHtml.includes('উত্তর লুকান'))
    assert.ok(cardRevealedHtml.includes('সঠিক উত্তর: ক. প্রাচীন বাংলা'))
    assert.ok(cardRevealedHtml.includes('ব্যাখ্যা:'))

    const paginationHtml = renderToStaticMarkup(
      React.createElement(PracticePagination, {
        pagination: {
          page: 2,
          total_pages: 5,
          has_prev: true,
          has_next: true,
        },
        onPageChange: () => {},
      })
    )
    assert.ok(paginationHtml.includes('আগের পেজ'))
    assert.ok(paginationHtml.includes('পরের পেজ'))
  } finally {
    await vite.close()
  }
})
