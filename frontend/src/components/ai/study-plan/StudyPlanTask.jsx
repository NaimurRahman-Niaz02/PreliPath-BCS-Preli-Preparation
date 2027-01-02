import { ArrowRight, CheckCircle2, Clock, RotateCcw, SkipForward } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  ACTIVITY_TYPE_META,
  TASK_STATUS_META,
  buildStudyTaskActionLink,
  formatMinutesBn,
} from '../../../utils/studyPlanFormat'
import { PRIORITY_META } from '../../../utils/weaknessAnalysisFormat'

export default function StudyPlanTask({
  task,
  isReadOnly = false,
  isUpdating = false,
  onUpdateStatus,
}) {
  const activityMeta =
    ACTIVITY_TYPE_META[task.activity_type] || ACTIVITY_TYPE_META.topic_revision
  const statusMeta = TASK_STATUS_META[task.status] || TASK_STATUS_META.pending
  const priorityMeta = PRIORITY_META[task.priority] || PRIORITY_META.medium
  const actionLink = buildStudyTaskActionLink(task)

  const isCompleted = task.status === 'completed'
  const isSkipped = task.status === 'skipped'

  return (
    <article
      className={`rounded-xl border p-4 transition ${
        isCompleted
          ? 'border-brand-sage/40 bg-emerald-50/40'
          : isSkipped
            ? 'border-app-border bg-app-bg/70 opacity-85'
            : 'border-app-border bg-white'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${activityMeta.badgeClass}`}
          >
            {activityMeta.label}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${priorityMeta.badgeClass}`}
          >
            {priorityMeta.label}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
          >
            {statusMeta.label}
          </span>
        </div>

        <span className="inline-flex items-center gap-1 text-xs font-semibold text-app-text-secondary">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{formatMinutesBn(task.estimated_minutes)}</span>
        </span>
      </div>

      <h4
        className={`mt-2.5 text-sm font-bold sm:text-base ${
          isCompleted ? 'text-brand-forest line-through decoration-brand-sage/60' : 'text-app-text'
        }`}
      >
        {task.title}
      </h4>

      <p className="mt-1 text-xs leading-relaxed text-app-text-secondary sm:text-sm">
        {task.description}
      </p>

      {(task.subject_name || task.topic_name || task.exam_title) ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-medium text-app-text-secondary">
          {task.subject_name ? (
            <span className="rounded-lg border border-app-border bg-app-bg px-2 py-0.5">
              বিষয়: {task.subject_name}
            </span>
          ) : null}
          {task.topic_name ? (
            <span className="rounded-lg border border-app-border bg-app-bg px-2 py-0.5">
              টপিক: {task.topic_name}
            </span>
          ) : null}
          {task.exam_title ? (
            <span className="rounded-lg border border-app-border bg-app-bg px-2 py-0.5">
              পরীক্ষা: {task.exam_title}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-app-border/70 pt-3">
        <div>
          {actionLink ? (
            <Link
              to={actionLink.to}
              className="inline-flex min-h-[34px] items-center gap-1 text-xs font-semibold text-brand-forest hover:underline"
            >
              <span>{actionLink.label}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </div>

        {!isReadOnly ? (
          <div className="flex flex-wrap items-center gap-2">
            {task.status !== 'completed' ? (
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onUpdateStatus?.(task.id, 'completed')}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-brand-forest px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-forest/90 disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>সম্পন্ন</span>
              </button>
            ) : null}

            {task.status === 'pending' ? (
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onUpdateStatus?.(task.id, 'skipped')}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-app-border bg-app-bg px-3 py-1.5 text-xs font-semibold text-app-text-secondary transition hover:bg-app-surface disabled:opacity-60"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>এড়িয়ে যান</span>
              </button>
            ) : null}

            {task.status !== 'pending' ? (
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onUpdateStatus?.(task.id, 'pending')}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-app-border bg-white px-3 py-1.5 text-xs font-semibold text-app-text-secondary transition hover:bg-app-bg disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>বাকি রাখুন</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  )
}
