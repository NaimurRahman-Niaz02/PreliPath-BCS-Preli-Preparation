import { useCallback, useEffect, useState } from 'react'
import {
  BookOpen,
  Clock,
  Loader2,
  RefreshCw,
  Shield,
  Users,
} from 'lucide-react'
import { AuthAlert } from '../components/authentication/AuthForm'
import AppShell from '../components/layout/AppShell'
import { getAdminOverview, getAdminUsers } from '../services/api/adminService'

export default function AdminPage() {
  const [overview, setOverview] = useState(null)
  const [users, setUsers] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  const loadAdminData = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const [overviewRes, usersRes] = await Promise.all([
        getAdminOverview(),
        getAdminUsers(),
      ])
      setOverview(overviewRes)
      setUsers(Array.isArray(usersRes?.users) ? usersRes.users : [])
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'অ্যাডমিন তথ্য লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAdminData()
  }, [loadAdminData])

  const stats = overview
    ? [
        {
          label: 'মোট ব্যবহারকারী',
          value: overview.total_users,
          sub: `সক্রিয়: ${overview.active_users}`,
          Icon: Users,
        },
        {
          label: 'অ্যাডমিন ও শিক্ষার্থী',
          value: `${overview.admin_count} / ${overview.student_count}`,
          sub: 'অ্যাডমিন / শিক্ষার্থী',
          Icon: Shield,
        },
        {
          label: 'সক্রিয় সেশন ও পেন্ডিং',
          value: `${overview.active_sessions_count} / ${overview.pending_registrations_count}`,
          sub: 'সেশন / যাচাই অপেক্ষমাণ',
          Icon: Clock,
        },
        {
          label: 'প্রশ্ন ব্যাংক',
          value: overview.total_questions,
          sub: `${overview.total_subjects} বিষয়, ${overview.total_topics} টপিক`,
          Icon: BookOpen,
        },
      ]
    : []

  return (
    <AppShell>
      <div className="space-y-6">
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-maroon/10 text-brand-maroon">
              <Shield className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-app-text">
                অ্যাডমিন প্যানেল
              </h1>
              <p className="mt-0.5 text-sm text-app-muted">
                রোল-ভিত্তিক নিরাপদ প্ল্যাটফর্ম সারসংক্ষেপ এবং ব্যবহারকারী তালিকা।
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadAdminData}
            disabled={isLoading}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-app-border bg-app-bg px-4 py-2 text-xs font-semibold text-app-text transition hover:bg-app-border/35 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>রিফ্রেশ</span>
          </button>
        </section>

        <AuthAlert variant="error" message={errorMessage} />

        {isLoading && !overview ? (
          <div className="flex items-center gap-2 rounded-2xl border border-app-border bg-app-surface p-6 text-sm text-app-muted">
            <Loader2 className="h-5 w-5 animate-spin text-brand-forest" aria-hidden="true" />
            <span>অ্যাডমিন ড্যাশবোর্ড লোড হচ্ছে...</span>
          </div>
        ) : (
          <>
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {stats.map(({ label, value, sub, Icon }) => (
                <article
                  key={label}
                  className="rounded-2xl border border-app-border bg-app-surface p-4 shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-app-muted">{label}</p>
                    <Icon className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-app-text">{value}</p>
                  <p className="mt-1 text-xs text-app-muted">{sub}</p>
                </article>
              ))}
            </section>

            <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
              <h2 className="text-base font-bold text-app-text">
                নিবন্ধিত ব্যবহারকারী ({users.length})
              </h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-app-border text-xs text-app-muted">
                      <th className="py-2.5 pr-4 font-semibold">নাম</th>
                      <th className="py-2.5 pr-4 font-semibold">ইমেইল</th>
                      <th className="py-2.5 pr-4 font-semibold">রোল</th>
                      <th className="py-2.5 pr-4 font-semibold">লগইন মাধ্যম</th>
                      <th className="py-2.5 font-semibold">অবস্থা</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-app-border">
                    {users.map((item) => (
                      <tr key={item.id}>
                        <td className="py-3 pr-4 font-medium text-app-text">
                          {item.full_name}
                        </td>
                        <td className="py-3 pr-4 text-app-muted">{item.email}</td>
                        <td className="py-3 pr-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              item.role === 'admin'
                                ? 'bg-brand-maroon/10 text-brand-maroon'
                                : 'bg-brand-sage/15 text-brand-forest'
                            }`}
                          >
                            {item.role === 'admin' ? 'অ্যাডমিন' : 'শিক্ষার্থী'}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-xs text-app-muted">
                          {Array.isArray(item.auth_providers) && item.auth_providers.length > 0
                            ? item.auth_providers.join(', ')
                            : item.has_password
                              ? 'email'
                              : 'google'}
                        </td>
                        <td className="py-3 text-xs">
                          <span
                            className={
                              item.is_active
                                ? 'font-semibold text-brand-forest'
                                : 'font-semibold text-app-error'
                            }
                          >
                            {item.is_active ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  )
}
