import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  ClipboardList,
  Clock,
  CreditCard,
  Loader2,
  RefreshCw,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminStatCard from '../../components/admin/AdminStatCard'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import {
  AdminHorizontalBreakdownChart,
  AdminRatioCard,
  AdminTrendBarChart,
} from '../../components/admin/charts/AdminCharts'
import { getAdminOverview } from '../../services/api/adminService'
import {
  formatAdminDateTimeBn,
  formatAdminNumber,
  formatMoneyBdt,
} from '../../utils/adminFormat'

const PERIOD_OPTIONS = [
  { key: '7d', label: 'গত ৭ দিন' },
  { key: '30d', label: 'গত ৩০ দিন' },
  { key: '90d', label: 'গত ৯০ দিন' },
  { key: 'all', label: 'সব সময়' },
]

export default function AdminOverviewPage({
  initialOverview = null,
  initialError = '',
}) {
  const [period, setPeriod] = useState('30d')
  const [overview, setOverview] = useState(initialOverview)
  const [isLoading, setIsLoading] = useState(!initialOverview && !initialError)
  const [errorMessage, setErrorMessage] = useState(initialError)

  const loadOverview = useCallback(async (selectedPeriod) => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const data = await getAdminOverview({ period: selectedPeriod })
      setOverview(data)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'অ্যাডমিন সারসংক্ষেপ লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (initialOverview !== null || initialError) {
      return
    }
    loadOverview(period)
  }, [period, initialOverview, initialError, loadOverview])

  const userStats = overview?.user_stats || {}
  const subStats = overview?.subscription_stats || {}
  const qbStats = overview?.question_bank_stats || {}
  const examStats = overview?.exam_stats || {}
  const aiStats = overview?.ai_stats || {}
  const charts = overview?.charts || {}
  const recent = overview?.recent_activity || {}

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Top bar + Period filter */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
          <div>
            <h1 className="text-xl font-bold text-app-text sm:text-2xl">
              প্ল্যাটফর্ম অপারেশনাল সারসংক্ষেপ
            </h1>
            <p className="mt-1 text-xs text-app-muted sm:text-sm">
              PreliPath-এর ব্যবহারকারী, প্রশ্নব্যাংক, পরীক্ষা, সাবস্ক্রিপশন ও AI ব্যবহারের বাস্তবসম্মত তথ্য (Asia/Dhaka)।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="সময়সীমা ফিল্টার"
              className="inline-flex flex-wrap rounded-xl border border-app-border bg-app-bg p-1"
            >
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setPeriod(opt.key)}
                  aria-pressed={period === opt.key}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    period === opt.key
                      ? 'bg-brand-forest text-white'
                      : 'text-app-muted hover:text-app-text'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => loadOverview(period)}
              disabled={isLoading}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-app-border bg-app-surface px-3.5 py-1.5 text-xs font-semibold text-app-text hover:bg-app-bg disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>রিফ্রেশ</span>
            </button>
          </div>
        </section>

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error sm:text-sm"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </span>
            <button
              type="button"
              onClick={() => loadOverview(period)}
              className="rounded-xl border border-app-error/30 bg-white px-3 py-1.5 text-xs font-semibold text-app-error"
            >
              আবার চেষ্টা করুন
            </button>
          </div>
        ) : null}

        {isLoading && !overview ? (
          <div className="flex min-h-[220px] items-center justify-center gap-2 rounded-2xl border border-app-border bg-app-surface p-8 text-sm text-app-muted">
            <Loader2 className="h-5 w-5 animate-spin text-brand-forest" aria-hidden="true" />
            <span>প্ল্যাটফর্মের পরিসংখ্যান লোড হচ্ছে...</span>
          </div>
        ) : overview ? (
          <>
            {/* KPI Group 1: Users & Sessions */}
            <section aria-label="ব্যবহারকারী ও সেশন পরিসংখ্যান" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-app-text">
                  ব্যবহারকারী ও সেশন
                </h2>
                <Link
                  to="/admin/users"
                  className="text-xs font-semibold text-brand-forest hover:underline"
                >
                  ব্যবহারকারী ব্যবস্থাপনা দেখুন →
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <AdminStatCard
                  label="মোট নিবন্ধিত ব্যবহারকারী"
                  value={formatAdminNumber(userStats.total_users ?? overview.total_users)}
                  sub={`শিক্ষার্থী: ${formatAdminNumber(userStats.student_count ?? overview.student_count)} • অ্যাডমিন: ${formatAdminNumber(userStats.admin_count ?? overview.admin_count)}`}
                  icon={Users}
                  accent="forest"
                />
                <AdminStatCard
                  label="সক্রিয় অ্যাকাউন্ট (অ্যাডমিন + শিক্ষার্থী)"
                  value={formatAdminNumber(userStats.active_accounts ?? overview.active_users)}
                  sub={`নির্বাচিত সময়ে নতুন নিবন্ধন: ${formatAdminNumber(userStats.new_registrations ?? 0)}`}
                  icon={Shield}
                  accent="sage"
                />
                <AdminStatCard
                  label="সক্রিয় ডিভাইস সেশন"
                  value={formatAdminNumber(userStats.active_sessions ?? overview.active_sessions_count)}
                  sub="অ-বাতিল ও মেয়াদপূর্ণ সেশন (অ্যাকাউন্ট থেকে পৃথক)"
                  icon={Clock}
                  accent="forest"
                />
                <AdminStatCard
                  label="অপেক্ষমাণ নিবন্ধন"
                  value={formatAdminNumber(userStats.pending_registrations ?? overview.pending_registrations_count)}
                  sub="ইমেইল যাচাইয়ের অপেক্ষায়"
                  icon={Users}
                  accent="maroon"
                />
              </div>
            </section>

            {/* KPI Group 2: Subscriptions, Question Bank, Exams, AI */}
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <AdminStatCard
                label="সাবস্ক্রিপশন ও সিমুলেটেড লেনদেন"
                value={`Pro: ${formatAdminNumber(subStats.active_pro_subscribers ?? 0)}`}
                sub={`Free: ${formatAdminNumber(subStats.free_users ?? 0)} • মেয়াদোত্তীর্ণ: ${formatAdminNumber(subStats.expired_subscriptions ?? 0)} • সফল (সিমুলেটেড): ${formatAdminNumber(subStats.successful_transactions ?? 0)}`}
                icon={CreditCard}
                accent="maroon"
              />
              <AdminStatCard
                label="প্রশ্নব্যাংক"
                value={`${formatAdminNumber(qbStats.active_questions ?? overview.total_questions)} সক্রিয়`}
                sub={`নিষ্ক্রিয়: ${formatAdminNumber(qbStats.inactive_questions ?? 0)} • ${formatAdminNumber(qbStats.total_subjects ?? overview.total_subjects)} বিষয় • ${formatAdminNumber(qbStats.total_topics ?? overview.total_topics)} টপিক • ${formatAdminNumber(qbStats.import_batches ?? 0)} ইমপোর্ট`}
                icon={BookOpen}
                accent="forest"
              />
              <AdminStatCard
                label="পরীক্ষা ও অংশগ্রহণ"
                value={`${formatAdminNumber(examStats.published_exams ?? 0)} / ${formatAdminNumber(examStats.total_exams ?? 0)} প্রকাশিত`}
                sub={`খসড়া: ${formatAdminNumber(examStats.draft_exams ?? 0)} • সম্পন্ন প্রচেষ্টা: ${formatAdminNumber(examStats.completed_attempts ?? 0)} / ${formatAdminNumber(examStats.total_attempts ?? 0)}`}
                icon={ClipboardList}
                accent="sage"
              />
              <AdminStatCard
                label="AI ব্যবহার ও টোকেন"
                value={`${formatAdminNumber(aiStats.total_requests ?? 0)} অনুরোধ`}
                sub={`সম্পন্ন: ${formatAdminNumber(aiStats.completed_requests ?? 0)} • ব্যর্থ: ${formatAdminNumber(aiStats.failed_requests ?? 0)} • Gemini: ${formatAdminNumber(aiStats.gemini_requests ?? 0)} • টোকেন: ${formatAdminNumber(aiStats.total_tokens ?? 0)}`}
                icon={Sparkles}
                accent="maroon"
              />
            </section>

            {/* Charts */}
            <section aria-label="ডাটা চার্টসমূহ" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <AdminTrendBarChart
                title="নিবন্ধনের ধারা (দৈনিক)"
                data={charts.registration_trend}
                barColor="#17433F"
              />
              <AdminRatioCard
                title="সাবস্ক্রিপশন বণ্টন (Free বনাম Active Pro)"
                segments={charts.subscription_distribution || []}
              />
              <AdminTrendBarChart
                title="পরীক্ষায় অংশগ্রহণের ধারা"
                data={charts.exam_attempt_trend}
                barColor="#4B1426"
              />
              <AdminTrendBarChart
                title="AI অনুরোধের ধারা"
                data={charts.ai_request_trend}
                barColor="#558467"
              />
            </section>

            <section>
              <AdminHorizontalBreakdownChart
                title="বিষয়ভিত্তিক সক্রিয় প্রশ্ন বণ্টন"
                items={charts.question_bank_by_subject || []}
                labelKey="name"
                valueKey="active_questions"
                barColor="#17433F"
              />
            </section>

            {/* Recent Activity Streams */}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Recent Users */}
              <article className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-app-text">নতুন নিবন্ধিত ব্যবহারকারী</h3>
                  <Link to="/admin/users" className="text-xs font-semibold text-brand-forest hover:underline">
                    সব দেখুন
                  </Link>
                </div>
                <ul className="mt-3 divide-y divide-app-border text-xs">
                  {(recent.recent_users || []).length === 0 ? (
                    <li className="py-3 text-app-muted">কোনো সাম্প্রতিক নিবন্ধন নেই।</li>
                  ) : (
                    (recent.recent_users || []).map((u) => (
                      <li key={u.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <Link
                            to={`/admin/users/${u.id}`}
                            className="block truncate font-semibold text-app-text hover:text-brand-forest hover:underline"
                          >
                            {u.full_name}
                          </Link>
                          <span className="block truncate text-app-muted">{u.email}</span>
                        </div>
                        <span className="shrink-0 text-[11px] text-app-muted">
                          {formatAdminDateTimeBn(u.created_at)}
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              </article>

              {/* Recent Exam Attempts */}
              <article className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-app-text">সাম্প্রতিক পরীক্ষা প্রচেষ্টা</h3>
                  <Link to="/admin/exams" className="text-xs font-semibold text-brand-forest hover:underline">
                    পরীক্ষা দেখুন
                  </Link>
                </div>
                <ul className="mt-3 divide-y divide-app-border text-xs">
                  {(recent.recent_exam_attempts || []).length === 0 ? (
                    <li className="py-3 text-app-muted">কোনো সাম্প্রতিক পরীক্ষা প্রচেষ্টা নেই।</li>
                  ) : (
                    (recent.recent_exam_attempts || []).map((att) => (
                      <li key={att.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-app-text">
                            {att.user_name} • {att.mode_name}
                          </p>
                          <span className="text-app-muted">
                            {formatAdminDateTimeBn(att.started_at)}
                          </span>
                        </div>
                        <AdminStatusBadge status={att.status} />
                      </li>
                    ))
                  )}
                </ul>
              </article>

              {/* Recent Simulated Transactions */}
              <article className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-app-text">
                    সাম্প্রতিক সিমুলেটেড লেনদেন
                  </h3>
                  <Link to="/admin/subscriptions" className="text-xs font-semibold text-brand-forest hover:underline">
                    সাবস্ক্রিপশন দেখুন
                  </Link>
                </div>
                <ul className="mt-3 divide-y divide-app-border text-xs">
                  {(recent.recent_transactions || []).length === 0 ? (
                    <li className="py-3 text-app-muted">কোনো লেনদেন রেকর্ড নেই।</li>
                  ) : (
                    (recent.recent_transactions || []).map((tx) => (
                      <li key={tx.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-app-text">
                            {tx.user_name} • {tx.plan_code} ({formatMoneyBdt(tx.amount, tx.currency)})
                          </p>
                          <span className="text-app-muted">
                            {tx.transaction_reference}{' '}
                            {tx.is_simulated ? '• সিমুলেটেড' : ''}
                          </span>
                        </div>
                        <AdminStatusBadge status={tx.status} />
                      </li>
                    ))
                  )}
                </ul>
              </article>

              {/* Recent AI Requests & Audit Actions */}
              <article className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-app-text">সাম্প্রতিক AI ও অডিট কার্যক্রম</h3>
                  <div className="flex gap-3 text-xs font-semibold text-brand-forest">
                    <Link to="/admin/ai-usage" className="hover:underline">AI</Link>
                    <Link to="/admin/audit-logs" className="hover:underline">অডিট</Link>
                  </div>
                </div>
                <ul className="mt-3 divide-y divide-app-border text-xs">
                  {(recent.recent_ai_interactions || []).slice(0, 3).map((ai) => (
                    <li key={ai.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="truncate text-app-text">
                        AI ({ai.interaction_type}) • {ai.provider}
                      </span>
                      <AdminStatusBadge status={ai.status} />
                    </li>
                  ))}
                  {(recent.recent_audit_logs || []).slice(0, 3).map((log) => (
                    <li key={log.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="truncate text-app-text">
                        অডিট: {log.action} ({log.entity_type})
                      </span>
                      <span className="shrink-0 text-[11px] text-app-muted">
                        {formatAdminDateTimeBn(log.created_at)}
                      </span>
                    </li>
                  ))}
                  {(recent.recent_ai_interactions || []).length === 0 &&
                  (recent.recent_audit_logs || []).length === 0 ? (
                    <li className="py-3 text-app-muted">সাম্প্রতিক কোনো কার্যক্রম নেই।</li>
                  ) : null}
                </ul>
              </article>
            </section>
          </>
        ) : null}
      </div>
    </AdminLayout>
  )
}
