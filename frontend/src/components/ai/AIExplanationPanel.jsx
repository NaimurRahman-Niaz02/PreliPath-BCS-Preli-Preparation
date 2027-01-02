import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Loader2,
  LogIn,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { AI_MESSAGES } from '../../utils/aiErrorFormat'
import { getBengaliOptionLabel } from '../../utils/practiceFormat'

export function AIExplanationTriggerButton({
  buttonLabel = 'AI দিয়ে বুঝুন',
  state = null,
  onRequest = null,
  onToggleExpand = null,
}) {
  const status = state?.status || 'idle'
  const isLoading = status === 'loading'
  const isSuccess = status === 'success' && Boolean(state?.data?.ai_explanation)
  const isExpanded = state?.expanded !== false

  if (!isSuccess) {
    return (
      <button
        type="button"
        disabled={isLoading || !onRequest}
        onClick={() => onRequest && onRequest()}
        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-brand-maroon/30 bg-brand-maroon/5 px-3.5 py-1.5 text-xs font-semibold text-brand-maroon transition-colors hover:bg-brand-maroon hover:text-white disabled:cursor-not-allowed disabled:opacity-65 sm:text-sm"
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{isLoading ? AI_MESSAGES.loading : buttonLabel}</span>
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={() => onToggleExpand && onToggleExpand()}
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand-maroon/25 bg-brand-cream/65 px-3 py-1.5 text-xs font-bold text-brand-maroon transition-colors hover:bg-brand-cream sm:text-sm"
    >
      <Sparkles className="h-4 w-4" aria-hidden="true" />
      <span>PreliPath AI ব্যাখ্যা</span>
      {isExpanded ? (
        <ChevronUp className="h-4 w-4" aria-hidden="true" />
      ) : (
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  )
}

export default function AIExplanationPanel({
  visible = false,
  buttonLabel = 'AI দিয়ে বুঝুন',
  state = null,
  onRequest = null,
  onToggleExpand = null,
  compact = false,
  showTrigger = true,
}) {
  if (!visible) return null

  const status = state?.status || 'idle'
  const isSuccess = status === 'success' && Boolean(state?.data?.ai_explanation)
  const isExpanded = state?.expanded !== false
  const ai = state?.data?.ai_explanation || null

  const hasBody =
    status === 'login_required' ||
    status === 'entitlement_denied' ||
    status === 'limit_reached' ||
    status === 'error' ||
    (isSuccess && isExpanded && Boolean(ai))

  if (!showTrigger && !hasBody) {
    return null
  }

  return (
    <div className={compact ? 'mt-3' : 'mt-4 border-t border-black/10 pt-3.5'}>
      {showTrigger ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <AIExplanationTriggerButton
            buttonLabel={buttonLabel}
            state={state}
            onRequest={onRequest}
            onToggleExpand={onToggleExpand}
          />
        </div>
      ) : null}

      {status === 'login_required' ? (
        <div
          role="status"
          className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-app-border bg-app-bg px-3.5 py-2.5 text-xs text-app-text sm:text-sm"
        >
          <span className="font-medium">{state?.errorMessage || AI_MESSAGES.login}</span>
          <Link
            to="/login"
            className="inline-flex items-center gap-1 rounded-lg bg-brand-forest px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-forest/90"
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            <span>লগইন করুন</span>
          </Link>
        </div>
      ) : null}

      {status === 'entitlement_denied' ? (
        <div
          role="status"
          className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-maroon/30 bg-brand-cream/55 px-3.5 py-2.5 text-xs text-brand-maroon sm:text-sm"
        >
          <div className="flex items-center gap-2 font-medium">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{state?.errorMessage || AI_MESSAGES.proAccess}</span>
          </div>
          <Link
            to="/plans"
            className="inline-flex items-center rounded-lg bg-brand-maroon px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-maroon/90"
          >
            সাবস্ক্রিপশন দেখুন
          </Link>
        </div>
      ) : null}

      {status === 'limit_reached' ? (
        <div
          role="status"
          className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 sm:text-sm"
        >
          <span className="font-medium">{state?.errorMessage || AI_MESSAGES.limit}</span>
          <Link
            to="/plans"
            className="inline-flex items-center rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            প্ল্যান দেখুন
          </Link>
        </div>
      ) : null}

      {status === 'error' ? (
        <div
          role="alert"
          className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-app-error/30 bg-red-50 px-3.5 py-2.5 text-xs text-app-error sm:text-sm"
        >
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{state?.errorMessage || AI_MESSAGES.error}</span>
          </div>
          {onRequest ? (
            <button
              type="button"
              onClick={onRequest}
              className="inline-flex items-center gap-1 rounded-lg border border-app-error/30 bg-white px-3 py-1 text-xs font-semibold text-app-error hover:bg-red-100"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>আবার চেষ্টা করুন</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {isSuccess && isExpanded && ai ? (
        <div
          aria-label="AI প্রশ্নের বিস্তারিত ব্যাখ্যা"
          className="mt-3 space-y-3 rounded-xl border border-brand-maroon/25 bg-white p-3.5 text-xs leading-relaxed text-app-text sm:p-4 sm:text-sm"
        >
          <div>
            <p className="font-bold text-brand-maroon">মূল ধারণা</p>
            <p className="mt-1 text-app-text">{ai.concept_summary}</p>
            {ai.key_concept ? (
              <p className="mt-1.5 inline-block rounded-md bg-brand-cream/70 px-2.5 py-1 text-xs font-semibold text-brand-maroon">
                মূল পয়েন্ট: {ai.key_concept}
              </p>
            ) : null}
          </div>

          <div className="border-t border-app-border/70 pt-2.5">
            <p className="font-bold text-brand-forest">সঠিক উত্তর কেন সঠিক</p>
            <p className="mt-1 text-app-text">{ai.why_correct}</p>
          </div>

          <div className="border-t border-app-border/70 pt-2.5">
            <p className="font-bold text-app-text">তোমার নির্বাচিত উত্তর সম্পর্কে ব্যাখ্যা</p>
            <p className="mt-1 text-app-text">{ai.selected_answer_feedback}</p>
          </div>

          {Array.isArray(ai.option_explanations) && ai.option_explanations.length > 0 ? (
            <div className="border-t border-app-border/70 pt-2.5">
              <p className="font-bold text-app-text">অপশনগুলোর ব্যাখ্যা</p>
              <ul className="mt-1.5 space-y-1.5">
                {ai.option_explanations.map((opt) => (
                  <li
                    key={opt.option_key}
                    className="flex items-start gap-2 rounded-lg bg-app-bg/70 px-2.5 py-1.5"
                  >
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-forest/15 text-[11px] font-bold text-brand-forest">
                      {getBengaliOptionLabel(opt.option_key)}
                    </span>
                    <span className="text-app-text">{opt.explanation}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {ai.memory_tip ? (
            <div className="flex items-start gap-2 rounded-lg border border-brand-sage/35 bg-brand-cream/45 px-3 py-2 text-app-text">
              <Lightbulb
                className="mt-0.5 h-4 w-4 shrink-0 text-brand-maroon"
                aria-hidden="true"
              />
              <div>
                <p className="font-bold text-brand-maroon">মনে রাখার কৌশল</p>
                <p className="mt-0.5">{ai.memory_tip}</p>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
