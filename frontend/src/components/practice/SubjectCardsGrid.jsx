import {
  BookOpen,
  Brain,
  Calculator,
  ChevronRight,
  Cpu,
  FlaskConical,
  Globe,
  Landmark,
  Languages,
  Scale,
  SearchX,
  Trees,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { toBanglaDigits } from '../../utils/practiceFormat'

function resolveSubjectIcon(slug) {
  switch (slug) {
    case 'bangla-language-and-literature':
      return BookOpen
    case 'english-language-and-literature':
      return Languages
    case 'bangladesh-affairs':
      return Landmark
    case 'international-affairs':
      return Globe
    case 'geography-environment-and-disaster':
      return Trees
    case 'general-science':
      return FlaskConical
    case 'computer-and-ict':
      return Cpu
    case 'mathematical-reasoning':
      return Calculator
    case 'mental-ability':
      return Brain
    case 'ethics-and-good-governance':
      return Scale
    default:
      return BookOpen
  }
}

export default function SubjectCardsGrid({
  subjects,
  isLoading = false,
  searchQuery = '',
  onClearSearch = null,
}) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="h-32 animate-pulse rounded-xl border border-app-border bg-app-surface p-4"
          />
        ))}
      </div>
    )
  }

  if (!subjects || subjects.length === 0) {
    return (
      <div className="rounded-xl border border-app-border bg-app-surface px-5 py-10 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-cream/70 text-brand-maroon">
          <SearchX className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="mt-3 text-base font-bold text-app-text">
          কোনো বিষয় পাওয়া যায়নি
        </h2>
        <p className="mt-1 text-sm text-app-muted">
          {searchQuery
            ? `"${searchQuery}" এর সাথে মিল আছে এমন কোনো বিষয় পাওয়া যায়নি।`
            : 'এই মুহূর্তে কোনো সক্রিয় বিষয় তালিকাভুক্ত নেই।'}
        </p>
        {searchQuery && onClearSearch ? (
          <button
            type="button"
            onClick={onClearSearch}
            className="mt-4 inline-flex items-center rounded-lg border border-app-border bg-app-bg px-4 py-2 text-sm font-medium text-brand-forest transition-colors hover:bg-brand-cream/45"
          >
            সব বিষয় দেখুন
          </button>
        ) : null}
      </div>
    )
  }

  return (
    <section aria-label="বিষয়সমূহ" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {subjects.map((subject) => {
        const Icon = resolveSubjectIcon(subject.slug)
        const titleBn = subject.name_bn || subject.name
        const showEnglish = Boolean(subject.name_bn && subject.name && subject.name !== subject.name_bn)

        return (
          <Link
            key={subject.id}
            to={`/practice/subject/${subject.slug}`}
            className="group flex h-full flex-col justify-between rounded-xl border border-app-border bg-app-surface p-4 transition-all hover:border-brand-sage hover:bg-brand-cream/15 active:scale-[0.99]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-forest/10 text-brand-forest transition-colors group-hover:bg-brand-forest group-hover:text-white">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold leading-snug text-app-text group-hover:text-brand-forest">
                    {titleBn}
                  </h2>
                  {showEnglish ? (
                    <p className="mt-0.5 truncate text-xs text-app-muted">{subject.name}</p>
                  ) : null}
                </div>
              </div>
              <ChevronRight
                className="mt-1 h-4.5 w-4.5 shrink-0 text-app-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand-forest"
                aria-hidden="true"
              />
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-app-border/75 pt-3 text-xs font-medium text-app-muted">
              <span>{toBanglaDigits(subject.question_count)}টি প্রশ্ন</span>
              <span className="rounded-md bg-app-bg px-2 py-0.5 text-brand-maroon">
                {toBanglaDigits(subject.topic_count)}টি টপিক
              </span>
            </div>
          </Link>
        )
      })}
    </section>
  )
}
