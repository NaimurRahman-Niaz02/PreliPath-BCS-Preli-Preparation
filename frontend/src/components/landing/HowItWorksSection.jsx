import { HOW_IT_WORKS_STEPS } from '../../data/landingContent'

export default function HowItWorksSection() {
  return (
    <section className="py-12 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-xl text-center">
          <h2 className="text-2xl font-bold text-app-text sm:text-3xl">
            যেভাবে এগিয়ে যাবেন
          </h2>
          <p className="mt-2 text-sm text-app-muted sm:text-base">
            অ্যাকাউন্ট তৈরির মাধ্যমে আজই যুক্ত হন এবং পরবর্তী ধাপের সুবিধাগুলো চালু হওয়ার সঙ্গে সঙ্গে প্রস্তুতি শুরু করুন।
          </p>
        </div>

        <ol className="relative mt-7 grid gap-4 md:grid-cols-3 md:gap-5">
          {HOW_IT_WORKS_STEPS.map(({ stepNumber, title, description }, index) => (
            <li
              key={stepNumber}
              className="relative flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-5"
            >
              <div className="flex items-start gap-3">
                <span
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${
                    index === 0
                      ? 'bg-brand-forest text-white'
                      : 'bg-brand-cream text-brand-maroon'
                  }`}
                >
                  {stepNumber}
                </span>
                <div className="text-left">
                  <h3 className="text-base font-bold text-app-text">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-app-muted">
                    {description}
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
