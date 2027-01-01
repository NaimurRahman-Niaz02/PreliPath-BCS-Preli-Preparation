import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import logo from '../assets/prelipath-logo.png'
import { useAuth } from '../hooks/useAuth'

const PILLARS = [
  {
    title: 'বিষয়ভিত্তিক অনুশীলন',
    description: 'বিসিএস প্রিলিমিনারি সিলেবাসের প্রতিটি বিষয় ও টপিক ধরে তাৎক্ষণিক ব্যাখ্যাসহ অনুশীলন।',
    Icon: BookOpen,
    accent: 'bg-brand-sage/15 text-brand-forest',
  },
  {
    title: 'কুইক কমিউট ও ফুল মক',
    description: 'সময়সীমা ও নেগেটিভ মার্কিংসহ (+১ / -০.৫) বাস্তব পরীক্ষার পরিবেশে মডেল টেস্ট।',
    Icon: Clock,
    accent: 'bg-brand-cream text-brand-maroon',
  },
  {
    title: 'মিস্টেক ভল্ট',
    description: 'ভুল ও বাদ পড়া প্রশ্নগুলো স্বয়ংক্রিয়ভাবে সংরক্ষণ করে পুনরাবৃত্তির মাধ্যমে আয়ত্ত করা।',
    Icon: Layers,
    accent: 'bg-brand-maroon/10 text-brand-maroon',
  },
  {
    title: 'নিরাপদ অ্যাকাউন্ট ও অ্যানালিটিক্স',
    description: 'ইমেইল যাচাইকরণ ও Google সাইন-ইন সহ নিরাপদ শিক্ষার্থী প্রোফাইল ও অগ্রগতি ট্র্যাকিং।',
    Icon: Sparkles,
    accent: 'bg-brand-forest/10 text-brand-forest',
  },
]

export default function LandingPage() {
  const { isAuthenticated, isAdmin } = useAuth()

  return (
    <div className="min-h-dvh bg-app-bg text-app-text">
      <header className="border-b border-app-border bg-app-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-cream p-1.5">
              <img
                src={logo}
                alt="PreliPath লোগো"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <span className="block text-lg font-bold leading-tight text-brand-forest">
                PreliPath
              </span>
              <span className="block text-xs text-app-muted">
                বিসিএস প্রস্তুতির সঠিক পথ
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-2">
            {isAuthenticated ? (
              <>
                <Link
                  to="/dashboard"
                  className="inline-flex min-h-[40px] items-center rounded-xl bg-brand-forest px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-forest/90"
                >
                  ড্যাশবোর্ড
                </Link>
                {isAdmin && (
                  <Link
                    to="/admin"
                    className="inline-flex min-h-[40px] items-center rounded-xl border border-brand-maroon/30 bg-brand-cream/50 px-3.5 py-2 text-sm font-semibold text-brand-maroon transition hover:bg-brand-cream"
                  >
                    অ্যাডমিন
                  </Link>
                )}
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-app-border bg-app-surface px-4 py-2 text-sm font-semibold text-app-text transition hover:bg-app-bg"
                >
                  লগইন
                </Link>
                <Link
                  to="/register"
                  className="inline-flex min-h-[40px] items-center rounded-xl bg-brand-forest px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-forest/90"
                >
                  নিবন্ধন করুন
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-16">
        <section className="rounded-3xl border border-app-border bg-brand-forest px-6 py-10 text-white shadow-sm sm:px-10 sm:py-14">
          <div className="max-w-2xl space-y-5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-cream/20 px-3.5 py-1 text-xs font-semibold text-brand-cream">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>বিসিএস প্রিলিমিনারি প্রস্তুতি প্ল্যাটফর্ম</span>
            </span>

            <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
              বিসিএস প্রিলিমিনারি প্রস্তুতি—আরও গুছানো, আরও আত্মবিশ্বাসী
            </h1>

            <p className="text-base leading-relaxed text-brand-cream/95 sm:text-lg">
              বিষয়ভিত্তিক অনুশীলন, সময়নিষ্ঠ মডেল টেস্ট এবং ভুল প্রশ্নের স্মার্ট রিভিশনের মাধ্যমে আপনার বিসিএস প্রস্তুতিকে রাখুন সঠিক পথে।
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {isAuthenticated ? (
                <Link
                  to="/dashboard"
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-brand-cream px-5 py-2.5 text-sm font-bold text-brand-forest transition hover:bg-brand-cream/90"
                >
                  <span>ড্যাশবোর্ডে প্রবেশ করুন</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/register"
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-brand-cream px-5 py-2.5 text-sm font-bold text-brand-forest transition hover:bg-brand-cream/90"
                  >
                    <span>বিনামূল্যে শুরু করুন</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex min-h-[46px] items-center rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
                  >
                    লগইন করুন
                  </Link>
                </>
              )}
            </div>
          </div>
        </section>

        <section className="mt-10 grid gap-4 sm:grid-cols-2">
          {PILLARS.map(({ title, description, Icon, accent }) => (
            <article
              key={title}
              className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs"
            >
              <div className="flex items-start gap-3.5">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${accent}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-app-text">{title}</h2>
                  <p className="text-sm leading-relaxed text-app-muted">
                    {description}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </section>
      </main>

      <footer className="border-t border-app-border bg-app-surface py-5">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-app-muted sm:px-6">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-brand-sage" aria-hidden="true" />
            <span>PreliPath — বিসিএস প্রস্তুতির সঠিক পথ</span>
          </span>
          <Link to="/setup" className="font-medium text-brand-forest hover:underline">
            সিস্টেম স্ট্যাটাস
          </Link>
        </div>
      </footer>
    </div>
  )
}
