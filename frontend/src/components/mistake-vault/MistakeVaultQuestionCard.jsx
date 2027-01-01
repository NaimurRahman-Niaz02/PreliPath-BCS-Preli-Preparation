import { Archive, ArrowRight, RotateCcw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDhakaDateTime, toBanglaDigits } from '../../utils/examFormat'
import MistakeVaultProgress from './MistakeVaultProgress'

export default function MistakeVaultQuestionCard({
  item,
  isUpdatingStatus = false,
  onArchive,
  onRestore,
}) {
  const question = item.question || {}
  const subjectLabel = question.subject_name_bn || question.subject_name
  const topicLabel = question.topic_name_bn || question.topic_name

  return (
    <article className="flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-4 sm:p-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {question.question_number ? (
              <span className="rounded-md bg-brand-maroon px-2 py-0.5 font-semibold text-white">
                প্রশ্ন #{toBanglaDigits(question.question_number)}
              </span>
            ) : null}
            {subjectLabel ? (
              <span className="rounded-md border border-app-border bg-app-bg px-2 py-0.5 font-medium text-app-text">
                {subjectLabel}
              </span>
            ) : null}
            {topicLabel ? (
              <span className="rounded-md bg-brand-cream/65 px-2 py-0.5 font-medium text-brand-maroon">
                {topicLabel}
              </span>
            ) : null}
          </div>

          {!item.question_is_active ? (
            <span className="rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-app-error">
              প্রশ্ন নিষ্ক্রিয়
            </span>
          ) : null}
        </div>

        <h2 className="mt-3 text-base font-semibold leading-relaxed text-app-text">
          {question.question_text}
        </h2>

        <div className="mt-3.5">
          <MistakeVaultProgress
            status={item.status}
            consecutiveCorrect={item.consecutive_correct}
            masteryThreshold={item.mastery_threshold}
          />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-app-border/70 bg-app-bg/60 p-2.5 text-xs text-app-muted sm:grid-cols-3">
          <span>
            ভুল: <strong className="text-app-error">{toBanglaDigits(item.wrong_count)} বার</strong>
          </span>
          <span>
            বাদ: <strong className="text-app-text">{toBanglaDigits(item.skipped_count)} বার</strong>
          </span>
          <span className="col-span-2 sm:col-span-1">
            প্রথম যুক্ত: {formatDhakaDateTime(item.first_added_at)}
          </span>
          <span>সর্বশেষ পরীক্ষা: {formatDhakaDateTime(item.last_attempted_at)}</span>
          <span>
            সর্বশেষ চর্চা:{' '}
            {item.last_reviewed_at ? formatDhakaDateTime(item.last_reviewed_at) : '—'}
          </span>
          {item.mastered_at ? (
            <span className="font-semibold text-brand-forest">
              আয়ত্তের তারিখ: {formatDhakaDateTime(item.mastered_at)}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-app-border/75 pt-3">
        {item.status === 'archived' ? (
          <button
            type="button"
            disabled={isUpdatingStatus}
            onClick={() => onRestore(item.id)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-brand-forest/35 bg-brand-forest/5 px-4 py-2 text-xs font-semibold text-brand-forest transition hover:bg-brand-forest hover:text-white disabled:opacity-60 sm:text-sm"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>পুনরায় সক্রিয় করুন</span>
          </button>
        ) : (
          <Link
            to={`/mistake-vault/${item.id}`}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-forest/90 sm:text-sm"
          >
            <span>
              {item.status === 'mastered' ? 'আবার পর্যালোচনা করুন' : 'আবার চেষ্টা করুন'}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}

        {item.status !== 'archived' ? (
          <button
            type="button"
            disabled={isUpdatingStatus}
            onClick={() => onArchive(item.id)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-semibold text-app-muted transition hover:border-app-error/35 hover:text-app-error disabled:opacity-60"
          >
            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
            <span>আর্কাইভ করুন</span>
          </button>
        ) : null}
      </div>
    </article>
  )
}
