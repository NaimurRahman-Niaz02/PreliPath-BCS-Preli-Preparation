import { ArrowLeft, Clock } from 'lucide-react'
import { Link } from 'react-router-dom'
import PublicLayout from '../components/layout/PublicLayout'
import { PLATFORM_FEATURES } from '../data/landingContent'
import { useAuth } from '../hooks/useAuth'

export default function ComingSoonPage({ featureId }) {
  const { isAuthenticated } = useAuth()
  const feature =
    PLATFORM_FEATURES.find((item) => item.id === featureId) ||
    PLATFORM_FEATURES[0]
  const FeatureIcon = feature.Icon

  return (
    <PublicLayout>
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="rounded-2xl border border-app-border bg-app-surface p-6 shadow-xs sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-forest/10 text-brand-forest">
              <FeatureIcon className="h-6 w-6" aria-hidden="true" />
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-cream px-3 py-1 text-xs font-semibold text-brand-maroon">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>শীঘ্রই আসছে</span>
            </span>
          </div>

          <h1 className="mt-5 text-2xl font-bold text-app-text sm:text-3xl">
            {feature.label}
          </h1>

          <p className="mt-2.5 text-sm leading-relaxed text-app-muted sm:text-base">
            {feature.description}
          </p>

          <div className="mt-5 rounded-xl border border-app-border bg-app-bg p-4 text-xs leading-relaxed text-app-muted sm:text-sm">
            এই মডিউলটি বর্তমানে নির্মিত হচ্ছে এবং পরবর্তী উন্নয়ন ধাপে চালু করা হবে। অনুশীলন ও পরীক্ষা সুবিধা চালু হওয়ার সঙ্গে সঙ্গে আপনি আপনার অ্যাকাউন্ট থেকে তা ব্যবহার করতে পারবেন।
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-forest/90"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>হোম পেজে ফিরে যান</span>
            </Link>

            <Link
              to={isAuthenticated ? '/account' : '/register'}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-app-border bg-app-surface px-5 py-2.5 text-sm font-semibold text-app-text transition hover:bg-app-bg"
            >
              {isAuthenticated ? 'অ্যাকাউন্টে যান' : 'অ্যাকাউন্ট তৈরি করুন'}
            </Link>
          </div>
        </div>
      </main>
    </PublicLayout>
  )
}
