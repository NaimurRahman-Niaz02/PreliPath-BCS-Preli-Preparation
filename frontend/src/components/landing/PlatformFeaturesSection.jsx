import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PLATFORM_FEATURES } from '../../data/landingContent'

export default function PlatformFeaturesSection() {
  return (
    <section className="border-y border-app-border bg-app-surface py-12 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold text-app-text sm:text-3xl">
              প্রস্তুতি নিন
            </h2>
          </div>
          <p className="text-xs text-app-muted sm:text-sm">
            এই অংশগুলো ধাপে ধাপে চালু করা হবে।
          </p>
        </div>

        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PLATFORM_FEATURES.map(({ id, label, to, description, Icon }) => (
            <Link
              key={id}
              to={to}
              className="group flex flex-col justify-between rounded-xl border border-app-border bg-app-bg p-5 transition hover:border-brand-sage hover:bg-app-surface focus:outline-none focus:ring-2 focus:ring-brand-forest/30"
            >
              <div>
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-forest/10 text-brand-forest transition group-hover:bg-brand-forest group-hover:text-white">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="text-base font-bold text-app-text">
                    {label}
                  </h3>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-app-muted">
                  {description}
                </p>
              </div>

              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-brand-forest group-hover:underline">
                <span>বিস্তারিত দেখুন</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
