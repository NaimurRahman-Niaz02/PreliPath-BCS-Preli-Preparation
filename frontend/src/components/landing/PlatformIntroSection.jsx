import { BookCheck, CalendarCheck2, TrendingUp } from 'lucide-react'
import { VALUE_PROPOSITIONS } from '../../data/landingContent'

const PILLAR_ICONS = {
  organized: CalendarCheck2,
  'regular-practice': BookCheck,
  'personal-progress': TrendingUp,
}

export default function PlatformIntroSection() {
  return (
    <section className="bg-brand-forest py-12 text-white sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-bold text-white sm:text-3xl">
            আপনার বিসিএস প্রস্তুতির একটি নির্ভরযোগ্য সঙ্গী
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-brand-cream/95 sm:text-base">
            PreliPath-এর লক্ষ্য হলো বিসিএস প্রিলিমিনারি প্রস্তুতি, নিয়মিত অনুশীলন এবং ফলাফল পর্যালোচনাকে এক জায়গায় এনে আপনার পড়াশোনাকে সুশৃঙ্খল করা।
          </p>
        </div>

        <div className="mt-7 grid gap-4 sm:grid-cols-3">
          {VALUE_PROPOSITIONS.map(({ id, title, description }) => {
            const Icon = PILLAR_ICONS[id] || CalendarCheck2
            return (
              <article
                key={id}
                className="rounded-xl border border-white/15 bg-app-surface p-5 text-app-text"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-sage/15 text-brand-forest">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="text-left">
                    <h3 className="text-base font-bold text-app-text">{title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-app-muted">
                      {description}
                    </p>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
