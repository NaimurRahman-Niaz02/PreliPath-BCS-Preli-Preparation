import { CheckCircle2, ChevronDown, ChevronUp, Eye, Loader2, XCircle } from 'lucide-react'
import { getBengaliOptionLabel, toBanglaDigits } from '../../utils/practiceFormat'
import AIExplanationPanel, { AIExplanationTriggerButton } from '../ai/AIExplanationPanel'

const FONT_SIZE_CLASSES = {
  compact: {
    question: 'text-sm sm:text-base',
    option: 'text-xs sm:text-sm',
  },
  normal: {
    question: 'text-base sm:text-lg',
    option: 'text-sm sm:text-base',
  },
  large: {
    question: 'text-lg sm:text-xl',
    option: 'text-base sm:text-lg',
  },
}

export default function PracticeQuestionCard({
  question,
  optionStatuses = {},
  checkingOptionKey = null,
  revealedAnswer = null,
  isAnswerExpanded = false,
  isRevealingAnswer = false,
  isHighlighted = false,
  cardError = '',
  fontSize = 'normal',
  checkedOption = null,
  aiState = null,
  onCheckOption,
  onToggleAnswer,
  onRequestAI = null,
  onToggleAI = null,
}) {
  const sizeStyles = FONT_SIZE_CLASSES[fontSize] || FONT_SIZE_CLASSES.normal
  const topicLabel = question.topic_name_bn || question.topic_name
  const examMeta = [
    question.exam_name,
    question.exam_year ? toBanglaDigits(question.exam_year) : null,
  ]
    .filter(Boolean)
    .join(' • ')

  return (
    <article
      id={`question-${question.question_number}`}
      data-question-number={question.question_number}
      className={`scroll-mt-24 rounded-xl border bg-app-surface p-4 transition-all sm:p-5 ${
        isHighlighted
          ? 'border-brand-forest bg-brand-cream/20 ring-2 ring-brand-forest/35'
          : 'border-app-border'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-md bg-brand-maroon px-2.5 py-1 text-xs font-semibold text-white">
          প্রশ্ন {toBanglaDigits(question.question_number)}
        </span>

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-app-muted">
          {topicLabel ? (
            <span className="rounded-md border border-app-border bg-app-bg px-2 py-0.5 font-medium text-app-text">
              {topicLabel}
            </span>
          ) : null}
          {examMeta ? (
            <span className="rounded-md bg-brand-cream/65 px-2 py-0.5 font-medium text-brand-maroon">
              {examMeta}
            </span>
          ) : null}
        </div>
      </div>

      <h2
        className={`mt-3 font-semibold leading-relaxed text-app-text ${sizeStyles.question}`}
      >
        {question.question_text}
      </h2>

      <div className="mt-3.5 space-y-2" role="radiogroup" aria-label={`প্রশ্ন ${question.question_number} এর বিকল্পসমূহ`}>
        {question.options.map((option) => {
          const checkState = optionStatuses[option.key]
          const isCheckingThis = checkingOptionKey === option.key
          const isCorrectRevealed =
            isAnswerExpanded && revealedAnswer?.correct_option === option.key
          const isCorrectChecked = checkState === 'correct'
          const isWrongChecked = checkState === 'incorrect'

          let optionStyle =
            'border-app-border bg-app-bg/50 text-app-text hover:border-brand-sage hover:bg-brand-cream/20'
          if (isCorrectRevealed || isCorrectChecked) {
            optionStyle = 'border-brand-sage bg-emerald-50 text-brand-forest'
          } else if (isWrongChecked) {
            optionStyle = 'border-app-error/70 bg-red-50 text-app-error'
          }

          return (
            <button
              key={option.key}
              type="button"
              role="radio"
              aria-checked={Boolean(checkState || isCorrectRevealed)}
              disabled={isCheckingThis}
              onClick={() => onCheckOption(question.id, option.key, question.question_number)}
              className={`flex w-full items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${optionStyle}`}
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current/25 text-xs font-bold">
                  {getBengaliOptionLabel(option.key)}
                </span>
                <span className={`leading-relaxed ${sizeStyles.option}`}>{option.text}</span>
              </div>

              <span className="mt-0.5 shrink-0">
                {isCheckingThis ? (
                  <Loader2 className="h-4.5 w-4.5 animate-spin text-brand-forest" aria-hidden="true" />
                ) : isCorrectRevealed || isCorrectChecked ? (
                  <CheckCircle2 className="h-4.5 w-4.5 text-brand-forest" aria-hidden="true" />
                ) : isWrongChecked ? (
                  <XCircle className="h-4.5 w-4.5 text-app-error" aria-hidden="true" />
                ) : null}
              </span>
            </button>
          )
        })}
      </div>

      {cardError ? (
        <p role="alert" className="mt-2.5 text-xs font-medium text-app-error">
          {cardError}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-app-border/75 pt-3">
        <button
          type="button"
          onClick={() => onToggleAnswer(question.id, question.question_number)}
          disabled={isRevealingAnswer}
          className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-brand-forest/25 bg-brand-forest/5 px-3 py-1.5 text-xs font-semibold text-brand-forest transition-colors hover:bg-brand-forest hover:text-white disabled:opacity-60 sm:text-sm"
        >
          {isRevealingAnswer ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{isAnswerExpanded ? 'উত্তর লুকান' : 'উত্তর দেখুন'}</span>
          {isAnswerExpanded ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        {checkedOption && onRequestAI ? (
          <AIExplanationTriggerButton
            buttonLabel="AI দিয়ে বুঝুন"
            state={aiState}
            onRequest={() => onRequestAI(question.id)}
            onToggleExpand={() => onToggleAI && onToggleAI(question.id)}
          />
        ) : null}
      </div>

      {isAnswerExpanded && revealedAnswer ? (
        <div className="mt-3 rounded-lg border border-brand-sage/40 bg-brand-cream/40 p-3.5 text-sm text-app-text">
          <p className="font-bold text-brand-forest">
            সঠিক উত্তর: {getBengaliOptionLabel(revealedAnswer.correct_option)}.{' '}
            {revealedAnswer.correct_option_text}
          </p>
          {revealedAnswer.explanation ? (
            <p className="mt-2 whitespace-pre-line leading-relaxed text-app-text">
              <span className="font-semibold text-brand-maroon">ব্যাখ্যা: </span>
              {revealedAnswer.explanation}
            </p>
          ) : null}
        </div>
      ) : null}

      <AIExplanationPanel
        visible={Boolean(checkedOption && onRequestAI)}
        buttonLabel="AI দিয়ে বুঝুন"
        state={aiState}
        onRequest={() => onRequestAI && onRequestAI(question.id)}
        onToggleExpand={() => onToggleAI && onToggleAI(question.id)}
        compact
        showTrigger={false}
      />
    </article>
  )
}
