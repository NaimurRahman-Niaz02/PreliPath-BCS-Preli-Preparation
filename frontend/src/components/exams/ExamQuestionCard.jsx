import { AlertCircle, RefreshCw } from 'lucide-react'
import { toBanglaDigits } from '../../utils/examFormat'
import ExamOption from './ExamOption'
import MarkForReviewButton from './MarkForReviewButton'

export default function ExamQuestionCard({
  question,
  disabled = false,
  saveError = '',
  onSelectOrDeselect,
  onToggleReview,
  onRetrySave,
}) {
  return (
    <article
      id={`exam-q-${question.position}`}
      data-position={question.position}
      className="scroll-mt-24 rounded-xl border border-app-border bg-app-surface p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center rounded-md bg-brand-maroon px-2.5 py-1 text-xs font-semibold text-white">
            প্রশ্ন {toBanglaDigits(question.position)}
          </span>
          {question.subject_name ? (
            <span className="rounded-md border border-app-border bg-app-bg px-2 py-0.5 text-xs font-medium text-app-muted">
              {question.subject_name}
            </span>
          ) : null}
        </div>

        <MarkForReviewButton
          marked={Boolean(question.marked_for_review)}
          disabled={disabled}
          onToggle={() => onToggleReview(question.id, !question.marked_for_review)}
        />
      </div>

      <h2 className="mt-3 text-base font-semibold leading-relaxed text-app-text sm:text-lg">
        {question.question_text}
      </h2>

      <div
        className="mt-3.5 space-y-2"
        role="radiogroup"
        aria-label={`প্রশ্ন ${question.position} এর বিকল্পসমূহ`}
      >
        {(question.options || []).map((option) => {
          const isSelected = question.selected_answer === option.key
          return (
            <ExamOption
              key={option.key}
              option={option}
              isSelected={isSelected}
              disabled={disabled}
              onSelect={(key) => {
                // Explicit deselection: clicking the currently selected option clears it to null.
                const nextAnswer = isSelected ? null : key
                onSelectOrDeselect(question.id, nextAnswer)
              }}
            />
          )
        })}
      </div>

      {question.selected_answer ? (
        <p className="mt-2.5 text-xs text-app-muted">
          নির্বাচিত উত্তর মুছে ফেলতে চাইলে একই বিকল্পে আবার ক্লিক করুন।
        </p>
      ) : null}

      {saveError ? (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-app-error/30 bg-red-50 px-3 py-2 text-xs text-app-error"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{saveError}</span>
          </span>
          {onRetrySave ? (
            <button
              type="button"
              onClick={() => onRetrySave(question.id)}
              className="inline-flex items-center gap-1 rounded-md border border-app-error/30 bg-white px-2 py-1 font-semibold text-app-error"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>আবার চেষ্টা</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  )
}
