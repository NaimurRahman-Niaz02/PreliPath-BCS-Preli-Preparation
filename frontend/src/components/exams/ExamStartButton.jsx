import { AlertCircle, ArrowRight, CheckCircle2, Loader2, LogIn, Play, RotateCcw } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function ExamStartButton({
  isAuthenticated,
  exam,
  occurrence = null,
  paperReady = false,
  userContext = null,
  isStarting = false,
  errorMessage = '',
  conflictResumePath = '',
  onStart,
  loginFromPath = '/exams',
}) {
  const isScheduled = Boolean(occurrence)
  const isPastPractice = Boolean(
    occurrence?.is_past_practice ||
      occurrence?.occurrence_status === 'past' ||
      (!occurrence && exam?.availability_type === 'on_demand')
  )
  const isWindowOpen = !isScheduled || Boolean(occurrence?.is_within_window) || isPastPractice
  const completedAttemptId =
    userContext?.completed_attempt_id || userContext?.completed_occurrence_attempt_id || null
  const isLiveCompletedLocked = Boolean(
    isScheduled && !isPastPractice && occurrence?.is_within_window && completedAttemptId
  )

  if (!isAuthenticated) {
    return (
      <div className="space-y-2.5">
        <Link
          to="/login"
          state={{ from: { pathname: loginFromPath } }}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-forest px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-forest/90 sm:w-auto"
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          <span>লগইন করে পরীক্ষা শুরু করুন</span>
        </Link>
        <p className="text-xs text-app-muted">
          পরীক্ষায় অংশগ্রহণ করতে ও আপনার উত্তর ও ফলাফল সংরক্ষণ করতে লগইন প্রয়োজন।
        </p>
      </div>
    )
  }

  if (isLiveCompletedLocked) {
    return (
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-brand-forest">
          <CheckCircle2 className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
          <span>আপনি এই চলমান পরীক্ষায় ইতিমধ্যেই অংশগ্রহণ করেছেন।</span>
        </div>
        <Link
          to={`/exam-attempts/${completedAttemptId}/result`}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/90"
        >
          <span>ফলাফল দেখুন</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    )
  }

  if (userContext?.active_attempt_id && userContext?.active_attempt_same_exam) {
    return (
      <div className="space-y-2.5">
        <Link
          to={`/exam-attempts/${userContext.active_attempt_id}`}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-maroon px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-maroon/90 sm:w-auto"
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          <span>চলমান পরীক্ষা চালিয়ে যান</span>
        </Link>
        <p className="text-xs text-brand-maroon">
          আপনার এই পরীক্ষার একটি প্রচেষ্টা ইতিমধ্যেই চলমান রয়েছে।
        </p>
      </div>
    )
  }

  const otherActivePath =
    conflictResumePath ||
    (userContext?.active_attempt_id && !userContext?.active_attempt_same_exam
      ? `/exam-attempts/${userContext.active_attempt_id}`
      : '')

  const canStart = isWindowOpen && paperReady && !otherActivePath && !isStarting

  return (
    <div className="space-y-3">
      {otherActivePath ? (
        <div className="flex flex-col gap-2.5 rounded-xl border border-brand-maroon/30 bg-brand-cream/55 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-xs font-semibold text-brand-maroon sm:text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              আপনার অন্য একটি পরীক্ষা ইতিমধ্যেই চলমান রয়েছে। নতুন পরীক্ষা শুরুর আগে সেটি শেষ করুন।
            </span>
          </div>
          <Link
            to={otherActivePath}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brand-maroon px-3.5 py-2 text-xs font-semibold text-white"
          >
            <span>চলমান পরীক্ষায় যান</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <button
          type="button"
          disabled={!canStart}
          onClick={onStart}
          className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-maroon px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-maroon/90 disabled:cursor-not-allowed disabled:bg-app-border disabled:text-app-muted sm:w-auto"
        >
          {isStarting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : completedAttemptId ? (
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4" aria-hidden="true" />
          )}
          <span>
            {isStarting
              ? 'প্রশ্নপত্র লোড হচ্ছে...'
              : isPastPractice
                ? completedAttemptId
                  ? 'আবার অনুশীলন করুন'
                  : 'অনুশীলন শুরু করুন'
                : 'পরীক্ষা শুরু করুন'}
          </span>
        </button>

        {isPastPractice && completedAttemptId ? (
          <Link
            to={`/exam-attempts/${completedAttemptId}/result`}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-brand-forest bg-app-surface px-4 py-2.5 text-sm font-semibold text-brand-forest transition hover:bg-brand-forest/5 sm:w-auto"
          >
            <span>সর্বশেষ ফলাফল দেখুন</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : null}

        {!isWindowOpen ? (
          <p className="text-xs font-medium text-brand-maroon">
            নির্ধারিত শুরুর সময় হলে বাটনটি সক্রিয় হবে।
          </p>
        ) : !paperReady ? (
          <p className="text-xs font-medium text-app-error">
            এই পরীক্ষার প্রশ্নপত্র এখনো প্রস্তুত করা হয়নি।
          </p>
        ) : isPastPractice && completedAttemptId ? (
          <p className="w-full text-xs text-app-muted">
            নতুন করে অনুশীলন সম্পন্ন করলে আপনার আগের ফলাফলটি সর্বশেষ ফলাফল দিয়ে প্রতিস্থাপিত হবে।
          </p>
        ) : null}
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-app-error/30 bg-red-50 p-3 text-xs font-medium text-app-error sm:text-sm"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}
    </div>
  )
}
