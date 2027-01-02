import { CheckCircle2, HelpCircle, XCircle } from 'lucide-react'
import {
  formatScoreBangla,
  getBengaliOptionLabel,
  toBanglaDigits,
} from '../../utils/examFormat'

function statusMeta(status) {
  if (status === 'correct') {
    return {
      label: 'সঠিক',
      badgeClass: 'border-brand-sage/40 bg-emerald-50 text-brand-forest',
      Icon: CheckCircle2,
    }
  }
  if (status === 'incorrect') {
    return {
      label: 'ভুল',
      badgeClass: 'border-app-error/30 bg-red-50 text-app-error',
      Icon: XCircle,
    }
  }
  return {
    label: 'উত্তরহীন',
    badgeClass: 'border-app-border bg-app-bg text-app-muted',
    Icon: HelpCircle,
  }
}

export default function ExamQuestionReview({ questions = [] }) {
  if (!questions || questions.length === 0) return null

  return (
    <section aria-label="উত্তরপত্র পর্যালোচনা" className="space-y-3.5">
      <h2 className="text-lg font-bold text-app-text sm:text-xl">
        প্রশ্ন ও উত্তর পর্যালোচনা ({toBanglaDigits(questions.length)}টি)
      </h2>

      {questions.map((item) => {
        const meta = statusMeta(item.result_status)
        const Icon = meta.Icon
        return (
          <article
            key={item.id}
            className="rounded-xl border border-app-border bg-app-surface p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center rounded-md bg-brand-maroon px-2.5 py-1 text-xs font-semibold text-white">
                প্রশ্ন {toBanglaDigits(item.position)}
              </span>

              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{meta.label}</span>
                </span>
                <span className="text-xs font-bold text-app-text">
                  নম্বর:{' '}
                  {Number(item.awarded_marks) > 0
                    ? `+${formatScoreBangla(item.awarded_marks)}`
                    : formatScoreBangla(item.awarded_marks)}
                </span>
              </div>
            </div>

            <h3 className="mt-3 text-base font-semibold leading-relaxed text-app-text">
              {item.question_text}
            </h3>

            <div className="mt-3 space-y-2">
              {(item.options || []).map((opt) => {
                const isCorrectOpt = opt.key === item.correct_answer
                const isUserChoice = opt.key === item.selected_answer

                let optClass = 'border-app-border bg-app-bg/50 text-app-text'
                if (isCorrectOpt) {
                  optClass = 'border-brand-sage bg-emerald-50 text-brand-forest'
                } else if (isUserChoice && !isCorrectOpt) {
                  optClass = 'border-app-error/65 bg-red-50 text-app-error'
                }

                return (
                  <div
                    key={opt.key}
                    className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${optClass}`}
                  >
                    <div className="flex items-start gap-2">
                      <span className="font-bold">
                        {getBengaliOptionLabel(opt.key)}.
                      </span>
                      <span>{opt.text}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-bold">
                      {isUserChoice ? <span>আপনার উত্তর</span> : null}
                      {isCorrectOpt ? <span>সঠিক উত্তর</span> : null}
                    </div>
                  </div>
                )
              })}
            </div>

            {(item.subject_name || item.topic_name || item.explanation) ? (
              <div className="mt-3 space-y-1.5 rounded-lg border border-brand-sage/35 bg-brand-cream/40 p-3 text-sm leading-relaxed text-app-text">
                {(item.subject_name || item.topic_name) ? (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-app-muted sm:text-sm">
                    {item.subject_name ? (
                      <span>
                        <strong className="text-brand-forest">বিষয়: </strong>
                        {item.subject_name}
                      </span>
                    ) : null}
                    {item.topic_name ? (
                      <span>
                        <strong className="text-brand-forest">টপিক: </strong>
                        {item.topic_name}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {item.explanation ? (
                  <p>
                    <strong className="text-brand-maroon">ব্যাখ্যা: </strong>
                    {item.explanation}
                  </p>
                ) : null}
              </div>
            ) : null}
          </article>
        )
      })}
    </section>
  )
}
