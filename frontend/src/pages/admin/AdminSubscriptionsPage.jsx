import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, CreditCard, Info, ShieldCheck, Users } from 'lucide-react'
import AdminDataTable from '../../components/admin/AdminDataTable'
import AdminFilters from '../../components/admin/AdminFilters'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminPagination from '../../components/admin/AdminPagination'
import AdminStatCard from '../../components/admin/AdminStatCard'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import {
  getAdminEntitlements,
  getAdminSubscriptions,
  getAdminTransactions,
  updateAdminEntitlement,
} from '../../services/api/adminService'
import {
  formatAdminDateTimeBn,
  formatAdminNumber,
  formatMoneyBdt,
} from '../../utils/adminFormat'

export default function AdminSubscriptionsPage({
  initialSubscriptions = null,
  initialTransactions = null,
  initialEntitlements = null,
}) {
  const [tab, setTab] = useState('subscriptions')
  const [subData, setSubData] = useState(initialSubscriptions)
  const [txData, setTxData] = useState(initialTransactions)
  const [entData, setEntData] = useState(initialEntitlements)
  const [isLoading, setIsLoading] = useState(!initialSubscriptions)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const [search, setSearch] = useState('')
  const [planCode, setPlanCode] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [billingCycle, setBillingCycle] = useState('')
  const [page, setPage] = useState(1)

  const [editingEnt, setEditingEnt] = useState(null)
  const [entForm, setEntForm] = useState({
    access_mode: 'enabled',
    limit_value: '',
    limit_period: 'none',
  })

  const loadTab = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      if (tab === 'subscriptions') {
        const res = await getAdminSubscriptions({
          q: search || undefined,
          plan_code: planCode || undefined,
          status: statusFilter || undefined,
          billing_cycle: billingCycle || undefined,
          page,
          page_size: 20,
        })
        setSubData(res)
      } else if (tab === 'transactions') {
        const res = await getAdminTransactions({
          q: search || undefined,
          plan_code: planCode || undefined,
          payment_status: statusFilter || undefined,
          billing_cycle: billingCycle || undefined,
          page,
          page_size: 20,
        })
        setTxData(res)
      } else {
        setEntData(await getAdminEntitlements())
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'সাবস্ক্রিপশন তথ্য লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [tab, search, planCode, statusFilter, billingCycle, page])

  useEffect(() => {
    if (
      (tab === 'subscriptions' && initialSubscriptions !== null) ||
      (tab === 'transactions' && initialTransactions !== null) ||
      (tab === 'entitlements' && initialEntitlements !== null)
    ) {
      return
    }
    loadTab()
  }, [tab, initialSubscriptions, initialTransactions, initialEntitlements, loadTab])

  const handleSaveEntitlement = async (event) => {
    event.preventDefault()
    if (!editingEnt) return
    setErrorMessage('')
    setSuccessMessage('')
    try {
      await updateAdminEntitlement(editingEnt.id, {
        access_mode: entForm.access_mode,
        limit_value:
          entForm.access_mode === 'limited' && entForm.limit_value !== ''
            ? Number(entForm.limit_value)
            : null,
        limit_period:
          entForm.access_mode === 'limited' ? entForm.limit_period : 'none',
      })
      setEditingEnt(null)
      setSuccessMessage('প্ল্যান এনটাইটেলমেন্ট সফলভাবে আপডেট হয়েছে।')
      setEntData(await getAdminEntitlements())
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'আপডেট ব্যর্থ হয়েছে।')
    }
  }

  const overview = subData?.overview

  const subColumns = [
    {
      key: 'user',
      label: 'ব্যবহারকারী',
      render: (row) => (
        <div>
          <p className="font-bold text-app-text">{row.user_name}</p>
          <p className="text-xs text-app-muted">{row.user_email}</p>
        </div>
      ),
    },
    {
      key: 'plan',
      label: 'প্ল্যান ও সাইকেল',
      render: (row) => `${row.plan_name} (${row.billing_cycle || '—'})`,
    },
    {
      key: 'amount',
      label: 'মূল্য',
      render: (row) => formatMoneyBdt(row.amount_paid, row.currency),
    },
    {
      key: 'status',
      label: 'অবস্থা',
      render: (row) => (
        <div className="space-y-1">
          <AdminStatusBadge status={row.status} />
          {row.cancel_at_period_end ? (
            <p className="text-[11px] text-amber-700">মেয়াদ শেষে বাতিল হবে</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'dates',
      label: 'শুরু / মেয়াদ',
      render: (row) => (
        <div className="text-xs text-app-muted">
          <p>শুরু: {formatAdminDateTimeBn(row.starts_at)}</p>
          <p>মেয়াদ: {formatAdminDateTimeBn(row.expires_at)}</p>
        </div>
      ),
    },
  ]

  const txColumns = [
    {
      key: 'ref',
      label: 'রেফারেন্স',
      render: (row) => (
        <div>
          <p className="font-bold text-app-text">{row.transaction_reference}</p>
          <span className="text-[11px] font-semibold text-amber-800">
            {row.is_simulated ? 'সিমুলেটেড পেমেন্ট' : row.payment_method}
          </span>
        </div>
      ),
    },
    {
      key: 'user',
      label: 'ব্যবহারকারী',
      render: (row) => (
        <div>
          <p className="font-semibold text-app-text">{row.user_name}</p>
          <p className="text-xs text-app-muted">{row.user_email}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      label: 'প্ল্যান ও পরিমাণ',
      render: (row) =>
        `${row.plan_code} (${row.billing_cycle || '—'}) • ${formatMoneyBdt(row.amount, row.currency)}`,
    },
    {
      key: 'status',
      label: 'অবস্থা',
      render: (row) => <AdminStatusBadge status={row.status} />,
    },
    {
      key: 'dates',
      label: 'তারিখ',
      render: (row) => (
        <div className="text-xs text-app-muted">
          <p>তৈরি: {formatAdminDateTimeBn(row.created_at)}</p>
          <p>সম্পন্ন: {formatAdminDateTimeBn(row.paid_at)}</p>
        </div>
      ),
    },
  ]

  return (
    <AdminLayout>
      <div className="space-y-5">
        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
          <h1 className="text-xl font-bold text-app-text">সাবস্ক্রিপশন ও লেনদেন</h1>
          <p className="mt-1 text-xs text-app-muted sm:text-sm">
            Free ও Pro সাবস্ক্রিপশন, সিমুলেটেড লেনদেনের ইতিহাস এবং ফিচার এনটাইটেলমেন্ট নিয়ম।
          </p>

          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              বর্তমান সকল পেমেন্ট ট্রানজেকশন ডেভেলপমেন্ট <strong>সিমুলেটেড চেকআউট</strong> পদ্ধতিতে পরিচালিত — এগুলো প্রকৃত গেটওয়ে পেমেন্ট নয়।
            </span>
          </div>
        </section>

        {overview ? (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <AdminStatCard label="Free ব্যবহারকারী" value={formatAdminNumber(overview.free_users)} icon={Users} />
            <AdminStatCard label="সক্রিয় Pro" value={formatAdminNumber(overview.active_pro_subscribers)} accent="maroon" icon={ShieldCheck} />
            <AdminStatCard label="মেয়াদোত্তীর্ণ" value={formatAdminNumber(overview.expired_subscriptions)} />
            <AdminStatCard label="সফল লেনদেন (সিমুলেটেড)" value={formatAdminNumber(overview.successful_transactions)} accent="sage" icon={CreditCard} />
            <AdminStatCard label="অপেক্ষমাণ / ব্যর্থ" value={`${formatAdminNumber(overview.pending_transactions)} / ${formatAdminNumber(overview.failed_transactions)}`} />
          </section>
        ) : null}

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'subscriptions', label: 'সাবস্ক্রিপশন তালিকা' },
            { key: 'transactions', label: 'লেনদেন ইতিহাস (সিমুলেটেড)' },
            { key: 'entitlements', label: 'প্ল্যান এনটাইটেলমেন্ট' },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setTab(item.key)
                setStatusFilter('')
                setPage(1)
              }}
              className={`min-h-[38px] rounded-xl px-4 py-2 text-xs font-semibold transition ${
                tab === item.key
                  ? 'bg-brand-forest text-white'
                  : 'border border-app-border bg-app-surface text-app-text'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {errorMessage ? (
          <div role="alert" className="rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error">
            {errorMessage}
          </div>
        ) : null}

        {successMessage ? (
          <div className="flex items-center gap-2 rounded-2xl border border-brand-sage/45 bg-emerald-50 p-4 text-xs font-semibold text-brand-forest">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
        ) : null}

        {tab === 'subscriptions' ? (
          <>
            <AdminFilters
              searchValue={search}
              onSearchChange={(val) => {
                setSearch(val)
                setPage(1)
              }}
              searchPlaceholder="ব্যবহারকারীর নাম বা ইমেইল..."
              onReset={() => {
                setSearch('')
                setPlanCode('')
                setStatusFilter('')
                setBillingCycle('')
                setPage(1)
              }}
            >
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value)
                  setPage(1)
                }}
                className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
              >
                <option value="">সব অবস্থা</option>
                <option value="active">সক্রিয়</option>
                <option value="expired">মেয়াদোত্তীর্ণ</option>
                <option value="cancelled">বাতিল</option>
                <option value="superseded">প্রতিস্থাপিত</option>
              </select>
              <select
                value={billingCycle}
                onChange={(e) => {
                  setBillingCycle(e.target.value)
                  setPage(1)
                }}
                className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
              >
                <option value="">সব বিলিং সাইকেল</option>
                <option value="monthly">মাসিক</option>
                <option value="yearly">বাৎসরিক</option>
              </select>
            </AdminFilters>
            <AdminDataTable columns={subColumns} rows={subData?.items || []} isLoading={isLoading} />
            <AdminPagination pagination={subData?.pagination} onPageChange={setPage} />
          </>
        ) : tab === 'transactions' ? (
          <>
            <AdminFilters
              searchValue={search}
              onSearchChange={(val) => {
                setSearch(val)
                setPage(1)
              }}
              searchPlaceholder="রেফারেন্স বা ব্যবহারকারী খুঁজুন..."
              onReset={() => {
                setSearch('')
                setStatusFilter('')
                setBillingCycle('')
                setPage(1)
              }}
            >
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value)
                  setPage(1)
                }}
                className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
              >
                <option value="">সব পেমেন্ট অবস্থা</option>
                <option value="successful">সফল</option>
                <option value="pending">অপেক্ষমাণ</option>
                <option value="failed">ব্যর্থ</option>
                <option value="cancelled">বাতিল</option>
              </select>
            </AdminFilters>
            <AdminDataTable columns={txColumns} rows={txData?.items || []} isLoading={isLoading} />
            <AdminPagination pagination={txData?.pagination} onPageChange={setPage} />
          </>
        ) : (
          <div className="space-y-5">
            {editingEnt ? (
              <form
                onSubmit={handleSaveEntitlement}
                className="space-y-3 rounded-2xl border border-brand-forest/40 bg-app-surface p-5 shadow-xs"
              >
                <h2 className="text-sm font-bold text-app-text">
                  এনটাইটেলমেন্ট সম্পাদনা: {editingEnt.feature_code}
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="space-y-1 text-xs font-semibold">
                    <span>Access Mode</span>
                    <select
                      value={entForm.access_mode}
                      onChange={(e) =>
                        setEntForm((p) => ({ ...p, access_mode: e.target.value }))
                      }
                      className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                    >
                      <option value="enabled">enabled</option>
                      <option value="limited">limited</option>
                      <option value="disabled">disabled</option>
                      <option value="unconfigured">unconfigured</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-semibold">
                    <span>Limit Value (limited-এর জন্য)</span>
                    <input
                      type="number"
                      min={1}
                      disabled={entForm.access_mode !== 'limited'}
                      value={entForm.limit_value}
                      onChange={(e) =>
                        setEntForm((p) => ({ ...p, limit_value: e.target.value }))
                      }
                      className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm disabled:opacity-50"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-semibold">
                    <span>Limit Period</span>
                    <select
                      disabled={entForm.access_mode !== 'limited'}
                      value={entForm.access_mode === 'limited' ? entForm.limit_period : 'none'}
                      onChange={(e) =>
                        setEntForm((p) => ({ ...p, limit_period: e.target.value }))
                      }
                      className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm disabled:opacity-50"
                    >
                      {entForm.access_mode === 'limited' ? (
                        <>
                          <option value="day">day</option>
                          <option value="month">month</option>
                          <option value="lifetime">lifetime</option>
                        </>
                      ) : (
                        <option value="none">none</option>
                      )}
                    </select>
                  </label>
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white"
                  >
                    আপডেট করুন
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingEnt(null)}
                    className="rounded-xl border border-app-border bg-app-bg px-4 py-2 text-xs font-semibold"
                  >
                    বাতিল
                  </button>
                </div>
              </form>
            ) : null}

            {(entData?.plans || []).map((plan) => (
              <section
                key={plan.id}
                className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-app-text">
                    {plan.name_bn} ({plan.code})
                  </h2>
                  <span className="text-xs text-app-muted">
                    মাসিক: {formatMoneyBdt(plan.monthly_price, plan.currency)} • বাৎসরিক:{' '}
                    {formatMoneyBdt(plan.yearly_price, plan.currency)}
                  </span>
                </div>
                <div className="mt-3 divide-y divide-app-border text-xs">
                  {plan.entitlements.map((ent) => (
                    <div
                      key={ent.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <div>
                        <span className="font-bold text-app-text">{ent.feature_code}</span>
                        <span className="ml-2 text-app-muted">
                          {ent.access_mode}
                          {ent.access_mode === 'limited'
                            ? ` (${formatAdminNumber(ent.limit_value)} / ${ent.limit_period})`
                            : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEnt(ent)
                          setEntForm({
                            access_mode: ent.access_mode,
                            limit_value: ent.limit_value ?? '',
                            limit_period:
                              ent.access_mode === 'limited'
                                ? ent.limit_period || 'day'
                                : 'none',
                          })
                        }}
                        className="rounded-xl border border-app-border bg-app-bg px-3 py-1 font-semibold text-brand-forest hover:border-brand-forest"
                      >
                        পরিবর্তন
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
