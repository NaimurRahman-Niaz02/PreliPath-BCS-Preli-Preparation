import { ArrowRight, BookOpen, ClipboardList } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function HeroSection() {
  return (
    <section className="border-b border-app-border bg-app-surface py-10 sm:py-14 lg:py-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-3xl space-y-5">
          <h1 className="text-3xl font-bold leading-[1.28] tracking-tight text-app-text sm:text-4xl lg:text-[42px]">
            বিসিএস প্রস্তুতি হোক আরও গোছানো, আরও আত্মবিশ্বাসী।
          </h1>

          <p className="max-w-2xl text-base leading-relaxed text-app-muted sm:text-lg">
            পরিকল্পিত প্রস্তুতি, নিয়মিত অনুশীলন এবং নিজের অগ্রগতি পর্যালোচনার মাধ্যমে এগিয়ে যান বিসিএস প্রিলিমিনারির লক্ষ্যে।
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-start gap-3 rounded-xl border border-app-border bg-app-bg p-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-forest/10 text-brand-forest">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-app-text">বিষয়ভিত্তিক অনুশীলন</p>
                <p className="mt-0.5 text-xs text-app-muted">
                  ধাপে ধাপে প্রতিটি বিষয়ের প্রস্তুতি সাজানোর পরিকল্পনা
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-app-border bg-app-bg p-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-maroon/10 text-brand-maroon">
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-app-text">পরীক্ষা ও মূল্যায়ন</p>
                <p className="mt-0.5 text-xs text-app-muted">
                  সময়বদ্ধ পরীক্ষার মাধ্যমে নিজেকে যাচাই করার লক্ষ্য
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link
              to="/practice"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-brand-forest px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/90 focus:outline-none focus:ring-2 focus:ring-brand-forest/30"
            >
              <span>প্রস্তুতি শুরু করুন</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>

            <Link
              to="/plans"
              className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-app-border bg-app-bg px-5 py-2.5 text-sm font-semibold text-app-text transition hover:border-brand-sage hover:bg-app-surface focus:outline-none focus:ring-2 focus:ring-brand-forest/20"
            >
              প্ল্যান দেখুন
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
