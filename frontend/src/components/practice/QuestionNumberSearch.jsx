import { AlertCircle, Search } from 'lucide-react'
import { toBanglaDigits } from '../../utils/practiceFormat'

export default function QuestionNumberSearch({
  value,
  onChange,
  onSubmit,
  totalQuestions = 0,
  errorMessage = '',
  isSearching = false,
}) {
  return (
    <section aria-label="প্রশ্ন নম্বর দিয়ে খুঁজুন" className="w-full">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
        className="flex items-center gap-2"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-app-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            inputMode="numeric"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="প্রশ্ন নম্বর লিখুন (যেমন: ৮১)"
            aria-label="প্রশ্ন নম্বর লিখুন"
            className="w-full rounded-xl border border-app-border bg-app-surface py-2.5 pr-3 pl-9 text-sm text-app-text placeholder:text-app-muted focus:border-brand-forest focus:outline-none focus:ring-2 focus:ring-brand-forest/15 sm:text-base"
          />
        </div>
        <button
          type="submit"
          disabled={isSearching}
          aria-label="নির্দিষ্ট প্রশ্নে যান"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-forest/90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          <span>যান</span>
        </button>
      </form>

      {errorMessage ? (
        <div
          role="alert"
          className="mt-2 flex items-center gap-1.5 text-xs font-medium text-app-error sm:text-sm"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : totalQuestions > 0 ? (
        <p className="mt-1.5 text-xs text-app-muted">
          ১ থেকে {toBanglaDigits(totalQuestions)} এর মধ্যে যেকোনো প্রশ্ন নম্বর লিখে সরাসরি যেতে পারবেন।
        </p>
      ) : null}
    </section>
  )
}
