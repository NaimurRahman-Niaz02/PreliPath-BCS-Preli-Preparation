import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BookOpenCheck,
  KeyRound,
  Shield,
  ShieldCheck,
  UserCheck,
  UserCog,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import StudyPlanDashboardCard from '../components/ai/StudyPlanDashboardCard'
import WeaknessDashboardCard from '../components/ai/WeaknessDashboardCard'
import AppShell from '../components/layout/AppShell'
import { useAuth } from '../hooks/useAuth'
import { getCurrentStudyPlan, getLatestWeaknessAnalysis } from '../services/api/aiService'
import { mapAIExplanationError } from '../utils/aiErrorFormat'

export default function DashboardPage() {
  const { user, isAdmin, authProviders, authMode } = useAuth()
  const [weaknessLatest, setWeaknessLatest] = useState(null)
  const [isLoadingWeakness, setIsLoadingWeakness] = useState(true)
  const [weaknessError, setWeaknessError] = useState(null)
  const [studyPlanCurrent, setStudyPlanCurrent] = useState(null)
  const [isLoadingStudyPlan, setIsLoadingStudyPlan] = useState(true)
  const [studyPlanError, setStudyPlanError] = useState(null)

  useEffect(() => {
    let active = true
    setIsLoadingWeakness(true)
    setIsLoadingStudyPlan(true)
    getLatestWeaknessAnalysis('last_30_days')
      .then((res) => {
        if (active) {
          setWeaknessLatest(res)
          setWeaknessError(null)
        }
      })
      .catch((error) => {
        if (active) {
          setWeaknessLatest(null)
          setWeaknessError(mapAIExplanationError(error))
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingWeakness(false)
        }
      })

    getCurrentStudyPlan()
      .then((res) => {
        if (active) {
          setStudyPlanCurrent(res)
          setStudyPlanError(null)
        }
      })
      .catch((error) => {
        if (active) {
          setStudyPlanCurrent(null)
          setStudyPlanError(mapAIExplanationError(error))
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingStudyPlan(false)
        }
      })
    return () => {
      active = false
    }
  }, [])

  const hasPassword = Boolean(user?.has_password)
  const hasGoogle = authProviders.includes('google')

  return (
    <AppShell>
      <div className="space-y-6">
        <section className="rounded-2xl border border-app-border bg-app-surface p-6 shadow-xs sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-forest/10 text-brand-forest">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-app-text sm:text-2xl">
                  স্বাগতম, {user?.full_name || 'শিক্ষার্থী'}
                </h1>
                <p className="mt-1 text-sm text-app-text-secondary">
                  আপনার PreliPath সেশন সক্রিয় রয়েছে। বিসিএস প্রস্তুতি শুরু করার জন্য আপনার প্রোফাইল ও অ্যাকাউন্ট প্রস্তুত।
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-sage/40 bg-brand-cream/60 px-3 py-1 text-xs font-semibold text-brand-forest">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              সক্রিয় সেশন ({isAdmin ? 'অ্যাডমিন' : 'শিক্ষার্থী'})
            </span>
          </div>

          <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <dt className="text-xs font-medium text-app-text-secondary">
                ইমেইল ঠিকানা
              </dt>
              <dd className="mt-1 truncate text-sm font-semibold text-app-text">
                {user?.email || '—'}
              </dd>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <dt className="text-xs font-medium text-app-text-secondary">
                লক্ষ্য বিসিএস ব্যাচ
              </dt>
              <dd className="mt-1 text-sm font-semibold text-app-text">
                {user?.target_bcs_batch || 'নির্ধারিত নয়'}
              </dd>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <dt className="text-xs font-medium text-app-text-secondary">
                লগইন মাধ্যম
              </dt>
              <dd className="mt-1 text-sm font-semibold text-app-text">
                {hasPassword && hasGoogle
                  ? 'ইমেইল ও Google'
                  : hasGoogle
                    ? 'Google অ্যাকাউন্ট'
                    : hasPassword
                      ? 'ইমেইল ও পাসওয়ার্ড'
                      : 'নির্ধারিত নয়'}
              </dd>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <dt className="text-xs font-medium text-app-text-secondary">
                ব্যবহারকারীর ভূমিকা
              </dt>
              <dd className="mt-1 text-sm font-semibold text-app-text">
                {isAdmin ? 'অ্যাডমিন (admin)' : 'শিক্ষার্থী (student)'}
              </dd>
            </div>
          </dl>
        </section>

        <WeaknessDashboardCard
          latestData={weaknessLatest}
          isLoading={isLoadingWeakness}
          errorState={weaknessError}
        />

        <StudyPlanDashboardCard
          planResponse={studyPlanCurrent}
          isLoading={isLoadingStudyPlan}
          errorState={studyPlanError}
        />

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Link
            to="/account"
            className="group flex flex-col justify-between rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs transition hover:border-brand-sage"
          >
            <div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-forest/10 text-brand-forest">
                <UserCog className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-bold text-app-text">
                অ্যাকাউন্ট ও নিরাপত্তা
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-app-text-secondary">
                {hasPassword
                  ? 'পাসওয়ার্ড পরিবর্তন, Google সংযোগ এবং সক্রিয় ডিভাইস সেশন পরিচালনা করুন।'
                  : 'ইমেইল-পাসওয়ার্ড লগইনের জন্য নতুন পাসওয়ার্ড তৈরি করুন এবং সেশন দেখুন।'}
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-brand-forest group-hover:underline">
              <span>অ্যাকাউন্ট পেজে যান</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>

          <div className="flex flex-col justify-between rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
            <div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-cream text-brand-maroon">
                <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-bold text-app-text">
                প্রস্তুতি ও পরীক্ষা মডিউল
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-app-text-secondary">
                বিষয়ভিত্তিক অনুশীলন, কুইক কমিউট এবং পূর্ণাঙ্গ মক টেস্ট মডিউল পরবর্তী ধাপে যুক্ত হবে।
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-app-text-secondary">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>প্রমাণীকরণ সিস্টেম ({authMode === 'mock' ? 'লোকাল মোড' : 'লাইভ API'})</span>
            </span>
          </div>

          {isAdmin ? (
            <Link
              to="/admin"
              className="group flex flex-col justify-between rounded-2xl border border-brand-maroon/25 bg-brand-maroon/5 p-5 shadow-xs transition hover:border-brand-maroon/50"
            >
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-maroon text-white">
                  <Shield className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-4 text-base font-bold text-brand-maroon">
                  অ্যাডমিন প্যানেল
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-app-text-secondary">
                  প্ল্যাটফর্মের ব্যবহারকারী তালিকা, প্রশ্নব্যাংক পরিসংখ্যান এবং সিস্টেমের অবস্থা পর্যবেক্ষণ করুন।
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-brand-maroon group-hover:underline">
                <span>অ্যাডমিন প্যানেল খুলুন</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </Link>
          ) : null}
        </section>
      </div>
    </AppShell>
  )
}
