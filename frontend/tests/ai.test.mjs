import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createServer } from 'vite'
import { ApiError } from '../src/services/api/apiClient.js'
import { generateQuestionExplanation } from '../src/services/api/aiService.js'
import { AI_MESSAGES, mapAIExplanationError } from '../src/utils/aiErrorFormat.js'

const sampleAIResponse = {
  interaction_id: 'int-1',
  question_id: 'q-1',
  source: 'practice',
  selected_answer: 'B',
  correct_answer: 'A',
  is_selected_correct: false,
  static_explanation: 'ডাটাবেজের মূল ব্যাখ্যা।',
  ai_explanation: {
    concept_summary: 'চর্যাপদ বাংলা সাহিত্যের আদি নিদর্শন।',
    why_correct: 'প্রাচীন বাংলা ভাষায় চর্যাপদ রচিত হয়েছিল।',
    selected_answer_feedback: 'সংস্কৃত নয়, এটি প্রাচীন বাংলায় রচিত।',
    option_explanations: [
      { option_key: 'A', explanation: 'সঠিক উত্তর: প্রাচীন বাংলা।' },
      { option_key: 'B', explanation: 'সংস্কৃত ভুল বিকল্প।' },
    ],
    key_concept: 'বাংলা সাহিত্যের প্রাচীন যুগ',
    memory_tip: 'চর্যাপদ = প্রাচীন বাংলা।',
  },
}

test('aiService calls POST /ai/explanations with exact payload and wraps errors', async () => {
  const calls = []
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url, method: init?.method, body: init?.body })
      if (url.includes('/ai/explanations') && JSON.parse(init.body).vault_item_id === 'deny') {
        return new Response(
          JSON.stringify({
            status: 'entitlement_disabled',
            code: 'entitlement_disabled',
            message: 'এই সুবিধাটি ব্যবহার করতে আপনার সাবস্ক্রিপশন আপডেট করুন।',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response(JSON.stringify(sampleAIResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const mvRes = await generateQuestionExplanation({
      source: 'mistake_vault',
      vault_item_id: 'mv-99',
      review_id: 'rev-88',
      language: 'bn',
    })
    assert.equal(mvRes.interaction_id, 'int-1')
    assert.equal(calls[0].method, 'POST')
    assert.ok(calls[0].url.endsWith('/ai/explanations'))
    assert.deepEqual(JSON.parse(calls[0].body), {
      source: 'mistake_vault',
      vault_item_id: 'mv-99',
      review_id: 'rev-88',
      language: 'bn',
    })

    await assert.rejects(
      () =>
        generateQuestionExplanation({
          source: 'mistake_vault',
          vault_item_id: 'deny',
          review_id: 'rev-1',
        }),
      (err) => err instanceof ApiError && err.status === 403 && err.code === 'entitlement_disabled'
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('mapAIExplanationError maps auth, entitlement, limit, and provider errors safely', () => {
  assert.deepEqual(
    mapAIExplanationError(new ApiError('Unauthorized', { status: 401, code: 'not_authenticated' })),
    { status: 'login_required', message: AI_MESSAGES.login }
  )
  assert.deepEqual(
    mapAIExplanationError(new ApiError('Disabled', { status: 403, code: 'entitlement_disabled' })),
    { status: 'entitlement_denied', message: AI_MESSAGES.proAccess }
  )
  assert.deepEqual(
    mapAIExplanationError(new ApiError('Limit', { status: 403, code: 'entitlement_limit_reached' })),
    { status: 'limit_reached', message: AI_MESSAGES.limit }
  )
  assert.deepEqual(
    mapAIExplanationError(new ApiError('Raw internal provider stack', { status: 503, code: 'provider_unavailable' })),
    { status: 'error', message: AI_MESSAGES.error }
  )
})

test('Anushilon and Mistake Vault components render AI explainer states correctly', async () => {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  })

  try {
    const [{ default: PracticeQuestionCard }, { default: MistakeVaultAnswerFeedback }] =
      await Promise.all([
        vite.ssrLoadModule('/src/components/practice/PracticeQuestionCard.jsx'),
        vite.ssrLoadModule('/src/components/mistake-vault/MistakeVaultAnswerFeedback.jsx'),
      ])

    const sampleQuestion = {
      id: 'q-1',
      question_number: 1,
      question_text: 'চর্যাপদ কোন ভাষায় রচিত?',
      options: [
        { key: 'A', text: 'প্রাচীন বাংলা' },
        { key: 'B', text: 'সংস্কৃত' },
      ],
    }

    // 1. Anushilon BEFORE checking an answer -> AI button MUST NOT appear
    const beforeCheckHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PracticeQuestionCard, {
          question: sampleQuestion,
          checkedOption: null,
          onCheckOption: () => {},
          onToggleAnswer: () => {},
          onRequestAI: () => {},
        })
      )
    )
    assert.ok(!beforeCheckHtml.includes('AI দিয়ে বুঝুন'))

    // 2. Anushilon AFTER checking an answer -> AI button appears
    const afterCheckHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PracticeQuestionCard, {
          question: sampleQuestion,
          checkedOption: 'B',
          optionStatuses: { B: 'incorrect' },
          onCheckOption: () => {},
          onToggleAnswer: () => {},
          onRequestAI: () => {},
        })
      )
    )
    assert.ok(afterCheckHtml.includes('AI দিয়ে বুঝুন'))

    // 3. Loading state disables duplicate clicks and shows loading label
    const loadingHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PracticeQuestionCard, {
          question: sampleQuestion,
          checkedOption: 'B',
          aiState: { status: 'loading' },
          onCheckOption: () => {},
          onToggleAnswer: () => {},
          onRequestAI: () => {},
        })
      )
    )
    assert.ok(loadingHtml.includes(AI_MESSAGES.loading))
    assert.ok(loadingHtml.includes('disabled'))

    // 4. Success state renders structured Bangla explanation sections
    const successHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PracticeQuestionCard, {
          question: sampleQuestion,
          checkedOption: 'B',
          aiState: { status: 'success', data: sampleAIResponse, expanded: true },
          onCheckOption: () => {},
          onToggleAnswer: () => {},
          onRequestAI: () => {},
          onToggleAI: () => {},
        })
      )
    )
    assert.ok(successHtml.includes('মূল ধারণা'))
    assert.ok(successHtml.includes('সঠিক উত্তর কেন সঠিক'))
    assert.ok(successHtml.includes('তোমার নির্বাচিত উত্তর সম্পর্কে ব্যাখ্যা'))
    assert.ok(successHtml.includes('অপশনগুলোর ব্যাখ্যা'))
    assert.ok(successHtml.includes('মনে রাখার কৌশল'))

    // 5. Error, login, and entitlement states
    const loginHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PracticeQuestionCard, {
          question: sampleQuestion,
          checkedOption: 'B',
          aiState: { status: 'login_required', errorMessage: AI_MESSAGES.login },
          onCheckOption: () => {},
          onToggleAnswer: () => {},
          onRequestAI: () => {},
        })
      )
    )
    assert.ok(loginHtml.includes(AI_MESSAGES.login))
    assert.ok(loginHtml.includes('/login'))

    const proHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PracticeQuestionCard, {
          question: sampleQuestion,
          checkedOption: 'B',
          aiState: { status: 'entitlement_denied', errorMessage: AI_MESSAGES.proAccess },
          onCheckOption: () => {},
          onToggleAnswer: () => {},
          onRequestAI: () => {},
        })
      )
    )
    assert.ok(proHtml.includes(AI_MESSAGES.proAccess))
    assert.ok(proHtml.includes('/plans'))

    // 6. Mistake Vault feedback preserves static explanation on AI failure & shows AI trigger when review_id present
    const mvFeedbackErrorHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(MistakeVaultAnswerFeedback, {
          feedback: {
            review_id: 'rev-1',
            result_status: 'incorrect',
            selected_answer: 'B',
            correct_answer: 'A',
            correct_option_text: 'প্রাচীন বাংলা',
            explanation: 'ডাটাবেজের সংরক্ষিত ব্যাখ্যা।',
            consecutive_correct: 0,
            mastery_threshold: 2,
            status: 'active',
          },
          aiState: { status: 'error', errorMessage: AI_MESSAGES.error },
          onStartAnotherRetry: () => {},
          onRequestAI: () => {},
        })
      )
    )
    assert.ok(mvFeedbackErrorHtml.includes('ডাটাবেজের সংরক্ষিত ব্যাখ্যা।'))
    assert.ok(mvFeedbackErrorHtml.includes('AI দিয়ে বিস্তারিত বুঝুন'))
    assert.ok(mvFeedbackErrorHtml.includes(AI_MESSAGES.error))
    assert.ok(mvFeedbackErrorHtml.includes('আবার চেষ্টা করুন'))

    // 7. Mistake Vault without review_id does NOT show AI button
    const mvWithoutReviewIdHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(MistakeVaultAnswerFeedback, {
          feedback: {
            result_status: 'correct',
            selected_answer: 'A',
            correct_answer: 'A',
            correct_option_text: 'প্রাচীন বাংলা',
            explanation: 'মূল ব্যাখ্যা',
            consecutive_correct: 1,
            mastery_threshold: 2,
            status: 'active',
          },
          onRequestAI: () => {},
        })
      )
    )
    assert.ok(!mvWithoutReviewIdHtml.includes('AI দিয়ে বিস্তারিত বুঝুন'))
  } finally {
    await vite.close()
  }
})
