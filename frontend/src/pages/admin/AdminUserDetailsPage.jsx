import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  Shield,
  ShieldOff,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import AdminConfirmDialog from '../../components/admin/AdminConfirmDialog'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import {
  getAdminUserDetails,
  revokeAdminUserSession,
  updateAdminUserRole,
  updateAdminUserStatus,
} from '../../services/api/adminService'
import {
  formatAdminDateTimeBn,
  formatAdminNumber,
  formatMoneyBdt,
} from '../../utils/adminFormat'

export default function AdminUserDetailsPage({ initialDetails = null }) {
  const { userId } = useParams()
  const [details, setDetails] = useState(initialDetails)
  const [isLoading, setIsLoading] = useState(!initialDetails)
  const [errorMessage, setErrorMessage] = useState('')
  const [actionError, setActionError] = useState('')
  const [confirmState, setConfirmState] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const loadDetails = useCallback(async () => {
    if (!userId) return
    setIsLoading(true)
    setErrorMessage('')
    try {
      const data = await getAdminUserDetails(userId)
      setDetails(data)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ব্যবহারকারীর তথ্য লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    if (initialDetails !== null) return
    loadDetails()
  }, [initialDetails, loadDetails])

  const executeConfirmAction = async () => {
    if (!confirmState) return
    setIsSubmitting(true)
    setActionError('')
    try {
      let updated
      if (confirmState.type === 'status') {
        updated = await updateAdminUserStatus(details.user.id, {
          is_active: confirmState.nextValue,
        })
      } else if (confirmState.type === 'role') {
        updated = await updateAdminUserRole(details.user.id, {
          role: confirmState.nextValue,
        })
      } else if (confirmState.type === 'revoke_session') {
        updated = await revokeAdminUserSession(details.user.id, confirmState.sessionId)
      }
      if (updated) {
        setDetails(updated)
      }
      setConfirmState(null)
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'অপারেশনটি সম্পন্ন করা যায়নি।'
      )
      setConfirmState(null)
    } finally {
      setIsSubmitting(false)
    }
  }

  const user = details?.user || null

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/admin/users"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-forest hover:underline sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>ব্যবহারকারী তালিকায় ফিরুন</span>
          </Link>
        </div>

        {isLoading ? (
          <div className="flex min-h-[200px] items-center justify-center gap-2 rounded-2xl border border-app-border bg-app-surface p-8 text-sm text-app-muted">
            <Loader2 className="h-5 w-5 animate-spin text-brand-forest" aria-hidden="true" />
            <span>বিস্তারিত তথ্য লোড হচ্ছে...</span>
          </div>
        ) : errorMessage ? (
          <div role="alert" className="rounded-2xl border border-app-error/30 bg-red-50 p-5 text-sm font-semibold text-app-error">
            {errorMessage}
          </div>
        ) : user ? (
          <>
            {actionError ? (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error sm:text-sm"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            ) : null}

            {/* Account Summary & Actions */}
            <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-bold text-app-text">{user.full_name}</h1>
                    <AdminStatusBadge status={user.is_active ? 'active' : 'inactive'} />
                    <span className="inline-flex rounded-full bg-brand-maroon/10 px-2.5 py-0.5 text-xs font-bold text-brand-maroon">
                      {user.role === 'admin' ? 'অ্যাডমিন' : 'শিক্ষার্থী'}
                    </span>
                    <span className="inline-flex rounded-full border border-app-border bg-app-bg px-2.5 py-0.5 text-xs font-bold text-app-text">
                      {user.effective_plan}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-app-muted">{user.email}</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        type: 'status',
                        nextValue: !user.is_active,
                        title: user.is_active
                          ? 'অ্যাকাউন্ট নিষ্ক্রিয় করবেন?'
                          : 'অ্যাকাউন্ট সক্রিয় করবেন?',
                        message: user.is_active
                          ? `${user.full_name}-এর অ্যাকাউন্ট নিষ্ক্রিয় করলে সকল সক্রিয় ডিভাইস সেশন তাৎক্ষণিকভাবে বাতিল হবে।`
                          : `${user.full_name}-এর অ্যাকাউন্ট পুনরায় সক্রিয় করা হবে।`,
                        variant: user.is_active ? 'danger' : 'primary',
                      })
                    }
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                      user.is_active
                        ? 'border border-app-error/30 bg-red-50 text-app-error hover:bg-red-100'
                        : 'bg-brand-forest text-white hover:bg-brand-forest/90'
                    }`}
                  >
                    {user.is_active ? (
                      <>
                        <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>অ্যাকাউন্ট নিষ্ক্রিয় করুন</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>অ্যাকাউন্ট সক্রিয় করুন</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        type: 'role',
                        nextValue: user.role === 'admin' ? 'student' : 'admin',
                        title:
                          user.role === 'admin'
                            ? 'অ্যাডমিন থেকে শিক্ষার্থীতে পরিবর্তন করবেন?'
                            : 'ব্যবহারকারীকে অ্যাডমিন বানাবেন?',
                        message:
                          user.role === 'admin'
                            ? `${user.full_name}-এর অ্যাডমিন অধিকার প্রত্যাহার করা হবে। এই পরিবর্তন অডিট লগে সংরক্ষিত থাকবে।`
                            : `${user.full_name} সম্পূর্ণ অ্যাডমিন প্যানেলে প্রবেশের অধিকার পাবেন।`,
                        variant: user.role === 'admin' ? 'danger' : 'primary',
                      })
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-brand-maroon/30 bg-brand-maroon/5 px-3.5 py-1.5 text-xs font-semibold text-brand-maroon hover:bg-brand-maroon/10"
                  >
                    {user.role === 'admin' ? (
                      <>
                        <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>শিক্ষার্থীতে নামান</span>
                      </>
                    ) : (
                      <>
                        <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>অ্যাডমিন করুন</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-app-border bg-app-bg p-3">
                  <dt className="text-[11px] font-medium text-app-muted">লগইন মাধ্যম</dt>
                  <dd className="mt-1 text-xs font-bold text-app-text">
                    {(user.auth_providers || []).join(', ') || '—'}
                  </dd>
                </div>
                <div className="rounded-xl border border-app-border bg-app-bg p-3">
                  <dt className="text-[11px] font-medium text-app-muted">ইমেইল যাচাই</dt>
                  <dd className="mt-1 text-xs font-bold text-app-text">
                    {user.is_verified ? 'যাচাইকৃত' : 'অযাচাইকৃত'}
                  </dd>
                </div>
                <div className="rounded-xl border border-app-border bg-app-bg p-3">
                  <dt className="text-[11px] font-medium text-app-muted">নিবন্ধন তারিখ</dt>
                  <dd className="mt-1 text-xs font-bold text-app-text">
                    {formatAdminDateTimeBn(user.created_at)}
                  </dd>
                </div>
                <div className="rounded-xl border border-app-border bg-app-bg p-3">
                  <dt className="text-[11px] font-medium text-app-muted">সর্বশেষ লগইন</dt>
                  <dd className="mt-1 text-xs font-bold text-app-text">
                    {formatAdminDateTimeBn(user.last_login_at)}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Academic, Vault, AI & Subscription Summaries */}
            <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <article className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
                <h2 className="text-sm font-bold text-app-text">পরীক্ষা সারাংশ</h2>
                <p className="mt-2 text-2xl font-bold text-brand-forest">
                  {formatAdminNumber(details.exam_summary?.completed_attempts)} /{' '}
                  {formatAdminNumber(details.exam_summary?.total_attempts)}
                </p>
                <p className="text-xs text-app-muted">সম্পন্ন / মোট পরীক্ষা প্রচেষ্টা</p>
              </article>

              <article className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
                <h2 className="text-sm font-bold text-app-text">ভুলের খাতা</h2>
                <p className="mt-2 text-2xl font-bold text-brand-maroon">
                  {formatAdminNumber(details.mistake_vault_summary?.active)} সক্রিয়
                </p>
                <p className="text-xs text-app-muted">
                  আয়ত্তে: {formatAdminNumber(details.mistake_vault_summary?.mastered)} • মোট:{' '}
                  {formatAdminNumber(details.mistake_vault_summary?.total)}
                </p>
              </article>

              <article className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
                <h2 className="text-sm font-bold text-app-text">AI ব্যবহার</h2>
                <p className="mt-2 text-2xl font-bold text-app-text">
                  {formatAdminNumber(details.ai_usage_summary?.total)} অনুরোধ
                </p>
                <p className="text-xs text-app-muted">
                  সম্পন্ন: {formatAdminNumber(details.ai_usage_summary?.completed)} • ব্যর্থ:{' '}
                  {formatAdminNumber(details.ai_usage_summary?.failed)}
                </p>
              </article>
            </section>

            {/* Active Sessions */}
            <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
              <h2 className="text-base font-bold text-app-text">
                সক্রিয় ডিভাইস সেশন ({formatAdminNumber((details.active_sessions || []).length)})
              </h2>
              {(details.active_sessions || []).length === 0 ? (
                <p className="mt-3 text-xs text-app-muted">বর্তমানে কোনো সক্রিয় সেশন নেই।</p>
              ) : (
                <ul className="mt-3 divide-y divide-app-border">
                  {details.active_sessions.map((sess) => (
                    <li
                      key={sess.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-app-text">
                          {sess.device_info || 'অজানা ডিভাইস'} • IP: {sess.ip_address || '—'}
                        </p>
                        <p className="text-app-muted">
                          তৈরি: {formatAdminDateTimeBn(sess.created_at)} • মেয়াদ:{' '}
                          {formatAdminDateTimeBn(sess.expires_at)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            type: 'revoke_session',
                            sessionId: sess.id,
                            title: 'ডিভাইস সেশন বাতিল করবেন?',
                            message: 'এই সেশনটি তাৎক্ষণিকভাবে বাতিল হয়ে যাবে।',
                            variant: 'danger',
                          })
                        }
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-app-error/30 bg-red-50 px-3 py-1 font-semibold text-app-error hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>বাতিল করুন</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Subscription History */}
            <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
              <h2 className="text-base font-bold text-app-text">সাবস্ক্রিপশন ইতিহাস</h2>
              {(details.subscription_history || []).length === 0 ? (
                <p className="mt-3 text-xs text-app-muted">
                  কোনো পেইড বা সিমুলেটেড সাবস্ক্রিপশন রেকর্ড নেই (ডিফল্ট Free প্ল্যান)।
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-app-border text-xs">
                  {details.subscription_history.map((sub) => (
                    <li
                      key={sub.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <div>
                        <p className="font-semibold text-app-text">
                          {sub.plan_name} ({sub.billing_cycle || '—'}) •{' '}
                          {formatMoneyBdt(sub.amount_paid, sub.currency)}
                        </p>
                        <p className="text-app-muted">
                          শুরু: {formatAdminDateTimeBn(sub.starts_at)} • মেয়াদ:{' '}
                          {formatAdminDateTimeBn(sub.expires_at)}
                        </p>
                      </div>
                      <AdminStatusBadge status={sub.status} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}

        <AdminConfirmDialog
          isOpen={Boolean(confirmState)}
          title={confirmState?.title || ''}
          message={confirmState?.message || ''}
          variant={confirmState?.variant || 'danger'}
          isSubmitting={isSubmitting}
          onConfirm={executeConfirmAction}
          onCancel={() => setConfirmState(null)}
        />
      </div>
    </AdminLayout>
  )
}
