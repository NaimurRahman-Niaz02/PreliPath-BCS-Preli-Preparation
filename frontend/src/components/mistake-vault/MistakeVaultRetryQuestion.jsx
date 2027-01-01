import { AlertCircle, Archive, ArrowLeft, CheckCircle2, Loader2, RotateCcw, SkipForward } from 'lucide-react'
import { getBengaliOptionLabel, toBanglaDigits } from '../../utils/examFormat'
import MistakeVaultProgress from './MistakeVaultProgress'

export default function MistakeVaultRetryQuestion({
  item,
  selectedOption = null,
  isSubmitting = false,
  isRestoring = false,
  hasSubmittedCurrent = false,
  submitError = '',
  hasPendingNotice = false,
  onSelectOption,
  onSubmitAnswer,
  onSkipQuestion,
  onRestoreItem = null,
  onGoBack,
}) {
  const question = item.question || {}
  const subjectLabel = question.subject_name_bn || question.subject_name
  const topicLabel = question.topic_name_bn || question.topic_name
  const isInactive = !item.question_is_active
  const isArchived = item.status === 'archived'
  const isBlocked = isInactive || isArchived

  return (
    <section className="rounded-2xl border border-app-border bg-app-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {question.question_number ? (
            <span className="rounded-md bg-brand-maroon px-2.5 py-1 font-semibold text-white">
              প্রশ্ন #{toBanglaDigits(question.question_number)}
            </span>
          ) : null}
          {subjectLabel ? (
            <span className="rounded-md border border-app-border bg-app-bg px-2 py-0.5 font-medium text-app-text">
              {subjectLabel}
            </span>
          ) : null}
          {topicLabel ? (
            <span className="rounded-md bg-brand-cream/70 px-2 py-0.5 font-medium text-brand-maroon">
              {topicLabel}
            </span>
          ) : null}
        </div>

        <span className="text-xs text-app-muted">
          ভুল {toBanglaDigits(item.wrong_count)} • বাদ {toBanglaDigits(item.skipped_count)}
        </span>
      </div>

      <div className="mt-3">
        <MistakeVaultProgress
          status={item.status}
          consecutiveCorrect={item.consecutive_correct}
          masteryThreshold={item.mastery_threshold}
        />
      </div>

      <h1 className="mt-4 text-lg font-bold leading-relaxed text-app-text sm:text-xl">
        {question.question_text}
      </h1>

      {isArchived ? (
        <div
          role="alert"
          className="mt-4 flex flex-col gap-3 rounded-xl border border-brand-maroon/30 bg-brand-cream/60 p-3.5 text-sm text-brand-maroon sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2 font-medium">
            <Archive className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden="true" />
            <span>
              এই প্রশ্নটি আর্কাইভ করা আছে। পুনরায় অনুশীলন শুরু করতে প্রথমে প্রশ্নটি পুনরায় সক্রিয় করুন।
            </span>
          </div>
          {onRestoreItem ? (
            <button
              type="button"
              disabled={isRestoring}
              onClick={onRestoreItem}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white hover:bg-brand-forest/90 disabled:opacity-60 sm:text-sm"
            >
              {isRestoring ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              )}
              <span>পুনরায় সক্রিয় করুন</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {isInactive ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-app-error/30 bg-red-50 p-3.5 text-sm font-medium text-app-error"
        >
          <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden="true" />
          <span>
            এই প্রশ্নটি বর্তমানে প্রশ্নব্যাংকে সক্রিয় নয়, তাই নতুন করে অনুশীলন করা যাবে না। তবে আপনার পূর্বের ইতিহাস সংরক্ষিত আছে।
          </span>
        </div>
      ) : null}

      {hasPendingNotice && !hasSubmittedCurrent && !isBlocked ? (
        <p className="mt-3 rounded-lg border border-brand-sage/35 bg-brand-cream/40 px-3 py-2 text-xs font-medium text-brand-forest">
          পূর্বের একটি অমীমাংসিত প্রচেষ্টা পাওয়া গেছে। একই উত্তর পুনরায় পাঠালে দ্বৈত হিসাব হবে না।
        </p>
      ) : null}

      <div
        className="mt-4 space-y-2.5"
        role="radiogroup"
        aria-label="প্রশ্নের বিকল্পসমূহ"
      >
        {(question.options || []).map((option) => {
          const isSelected = selectedOption === option.key
          const disabled = isBlocked || isSubmitting || hasSubmittedCurrent

          return (
            <button
              key={option.key}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={disabled}
              onClick={() => onSelectOption(isSelected ? null : option.key)}
              className={`flex w-full items-start justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-brand-forest/25 disabled:cursor-not-allowed disabled:opacity-65 ${
                isSelected
                  ? 'border-brand-forest bg-brand-forest/10 text-brand-forest ring-1 ring-brand-forest/30'
                  : 'border-app-border bg-app-bg/50 text-app-text hover:border-brand-sage hover:bg-brand-cream/20'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <span
                  className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                    isSelected
                      ? 'border-brand-forest bg-brand-forest text-white'
                      : 'border-app-border bg-app-surface text-app-text'
                  }`}
                >
                  {getBengaliOptionLabel(option.key)}
                </span>
                <span className="text-sm leading-relaxed sm:text-base">{option.text}</span>
              </div>

              {isSelected ? (
                <span className="mt-1 shrink-0 rounded-md bg-brand-forest/15 px-2 py-0.5 text-[11px] font-semibold text-brand-forest">
                  নির্বাচিত
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      {submitError ? (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-app-error/30 bg-red-50 p-3 text-xs font-medium text-app-error sm:text-sm"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      ) : null}

      {!hasSubmittedCurrent ? (
        <div className="mt-5 flex flex-col gap-2.5 border-t border-app-border/75 pt-4 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            disabled={isBlocked || isSubmitting || !selectedOption}
            onClick={onSubmitAnswer}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/90 disabled:cursor-not-allowed disabled:bg-app-border disabled:text-app-muted"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            )}
            <span>উত্তর যাচাই করুন</span>
          </button>

          <button
            type="button"
            disabled={isBlocked || isSubmitting}
            onClick={onSkipQuestion}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-app-border bg-app-bg px-4 py-2.5 text-sm font-semibold text-app-text transition hover:border-brand-maroon hover:text-brand-maroon disabled:cursor-not-allowed disabled:opacity-55"
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            <span>প্রশ্নটি বাদ দিন</span>
          </button>

          <button
            type="button"
            onClick={onGoBack}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-app-border bg-app-surface px-4 py-2.5 text-sm font-semibold text-app-muted hover:text-app-text sm:ml-auto"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>ফিরে যান</span>
          </button>
        </div>
      ) : null}
    </section>
  )
}
