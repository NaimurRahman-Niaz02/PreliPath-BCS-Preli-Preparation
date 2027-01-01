import { CheckCircle2, HelpCircle, RotateCcw, XCircle } from 'lucide-react'
import { getBengaliOptionLabel, toBanglaDigits } from '../../utils/examFormat'
import AIExplanationPanel from '../ai/AIExplanationPanel'

export default function MistakeVaultAnswerFeedback({
  feedback,
  onStartAnotherRetry = null,
  questionIsActive = true,
  aiState = null,
  onRequestAI = null,
  onToggleAI = null,
}) {
  if (!feedback) return null

  const isCorrect = feedback.result_status === 'correct'
  const isWrong = feedback.result_status === 'incorrect'

  let boxClass = 'border-app-border bg-app-surface text-app-text'
  let headline = 'প্রশ্নটি বাদ দেওয়া হয়েছে।'
  let Icon = HelpCircle
  let iconClass = 'text-app-muted'

  if (isCorrect) {
    boxClass = 'border-brand-sage/50 bg-emerald-50 text-brand-forest'
    headline = 'সঠিক উত্তর!'
    Icon = CheckCircle2
    iconClass = 'text-brand-forest'
  } else if (isWrong) {
    boxClass = 'border-app-error/40 bg-red-50 text-app-error'
    headline = 'উত্তরটি সঠিক হয়নি। আবার অনুশীলন করুন।'
    Icon = XCircle
    iconClass = 'text-app-error'
  }

  return (
    <section
      aria-label="অনুশীলনের ফলাফল"
      className={`rounded-2xl border p-4 sm:p-6 ${boxClass}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconClass}`} aria-hidden="true" />
        <div>
          <h2 className="text-base font-bold sm:text-lg">{headline}</h2>
          <p className="mt-1 text-xs font-medium text-app-text sm:text-sm">
            আপনার উত্তর:{' '}
            <strong>
              {feedback.selected_answer
                ? getBengaliOptionLabel(feedback.selected_answer)
                : 'বাদ দেওয়া হয়েছে (—)'}
            </strong>{' '}
            • সঠিক উত্তর:{' '}
            <strong className="text-brand-forest">
              {getBengaliOptionLabel(feedback.correct_answer)}.{' '}
              {feedback.correct_option_text}
            </strong>
          </p>
        </div>
      </div>

      {feedback.explanation ? (
        <div className="mt-3 rounded-xl border border-app-border/75 bg-white/85 p-3.5 text-sm leading-relaxed text-app-text">
          <strong className="text-brand-maroon">ব্যাখ্যা: </strong>
          {feedback.explanation}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-black/10 pt-3 text-xs font-semibold text-app-text sm:text-sm">
        <div>
          <span>
            পরপর সঠিক উত্তর: {toBanglaDigits(feedback.consecutive_correct)} /{' '}
            {toBanglaDigits(feedback.mastery_threshold)}
          </span>
          <span className="ml-3 rounded-md bg-white/80 px-2 py-0.5 text-xs">
            অবস্থা:{' '}
            {feedback.status === 'mastered'
              ? 'আয়ত্তে এসেছে'
              : feedback.status === 'archived'
                ? 'আর্কাইভ'
                : 'চলমান'}
          </span>
        </div>

        {questionIsActive && onStartAnotherRetry ? (
          <button
            type="button"
            onClick={onStartAnotherRetry}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white hover:bg-brand-maroon/90 sm:text-sm"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>আরেকবার চেষ্টা করুন</span>
          </button>
        ) : null}
      </div>

      <AIExplanationPanel
        visible={Boolean(feedback?.review_id && onRequestAI)}
        buttonLabel="AI দিয়ে বিস্তারিত বুঝুন"
        state={aiState}
        onRequest={onRequestAI}
        onToggleExpand={onToggleAI}
      />
    </section>
  )
}
