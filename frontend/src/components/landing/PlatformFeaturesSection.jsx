import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PLATFORM_FEATURES } from '../../data/landingContent'

export default function PlatformFeaturesSection() {
  return (
    <section className="border-y border-app-border bg-app-surface py-12 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-bold text-app-text sm:text-3xl">
            প্রস্তুতি নিন
          </h2>
          <p className="mt-2 text-xs text-app-muted sm:text-sm">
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
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-forest/10 text-brand-forest transition group-hover:bg-brand-forest group-hover:text-white">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="text-left">
                  <h3 className="text-base font-bold text-app-text">
                    {label}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-app-muted">
                    {description}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-forest group-hover:underline">
                  <span>বিস্তারিত দেখুন</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
