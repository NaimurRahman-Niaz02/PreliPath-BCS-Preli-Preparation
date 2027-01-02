import { useCallback, useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import { Link } from 'react-router-dom'
import AdminDataTable from '../../components/admin/AdminDataTable'
import AdminFilters from '../../components/admin/AdminFilters'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminPagination from '../../components/admin/AdminPagination'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import { getAdminUsers } from '../../services/api/adminService'
import { formatAdminDateTimeBn } from '../../utils/adminFormat'

export default function AdminUsersPage({
  initialData = null,
  initialError = '',
}) {
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [isActiveFilter, setIsActiveFilter] = useState('')
  const [plan, setPlan] = useState('')
  const [isVerified, setIsVerified] = useState('')
  const [sortBy, setSortBy] = useState('created_at')
  const [sortOrder, setSortOrder] = useState('desc')
  const [page, setPage] = useState(1)

  const [data, setData] = useState(initialData)
  const [isLoading, setIsLoading] = useState(!initialData && !initialError)
  const [errorMessage, setErrorMessage] = useState(initialError)

  const loadUsers = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const res = await getAdminUsers({
        q: search || undefined,
        role: role || undefined,
        is_active: isActiveFilter === '' ? undefined : isActiveFilter,
        plan: plan || undefined,
        is_verified: isVerified === '' ? undefined : isVerified,
        sort_by: sortBy,
        sort_order: sortOrder,
        page,
        page_size: 20,
      })
      setData(res)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ব্যবহারকারী তালিকা লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [search, role, isActiveFilter, plan, isVerified, sortBy, sortOrder, page])

  useEffect(() => {
    if (initialData !== null || initialError) {
      return
    }
    loadUsers()
  }, [loadUsers, initialData, initialError])

  const resetFilters = () => {
    setSearch('')
    setRole('')
    setIsActiveFilter('')
    setPlan('')
    setIsVerified('')
    setSortBy('created_at')
    setSortOrder('desc')
    setPage(1)
  }

  const columns = [
    {
      key: 'full_name',
      label: 'ব্যবহারকারী',
      render: (row) => (
        <div>
          <Link
            to={`/admin/users/${row.id}`}
            className="font-bold text-app-text hover:text-brand-forest hover:underline"
          >
            {row.full_name}
          </Link>
          <p className="text-xs text-app-muted">{row.email}</p>
          {row.target_bcs_batch ? (
            <p className="text-[11px] text-app-muted">ব্যাচ: {row.target_bcs_batch}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'role',
      label: 'রোল',
      render: (row) => (
        <span
          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            row.role === 'admin'
              ? 'bg-brand-maroon/10 text-brand-maroon'
              : 'bg-brand-sage/15 text-brand-forest'
          }`}
        >
          {row.role === 'admin' ? 'অ্যাডমিন' : 'শিক্ষার্থী'}
        </span>
      ),
    },
    {
      key: 'effective_plan',
      label: 'প্ল্যান',
      render: (row) => (
        <span
          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
            row.effective_plan === 'PRO'
              ? 'bg-brand-maroon text-white'
              : 'border border-app-border bg-app-bg text-app-text'
          }`}
        >
          {row.effective_plan || 'FREE'}
        </span>
      ),
    },
    {
      key: 'auth_providers',
      label: 'মাধ্যম ও যাচাই',
      render: (row) => (
        <div className="space-y-1 text-xs">
          <p className="font-medium text-app-text">
            {(row.auth_providers || []).join(', ') || '—'}
          </p>
          <p className={row.is_verified ? 'text-brand-forest' : 'text-amber-700'}>
            {row.is_verified ? 'ইমেইল যাচাইকৃত' : 'অযাচাইকৃত'}
          </p>
        </div>
      ),
    },
    {
      key: 'is_active',
      label: 'অবস্থা',
      render: (row) => (
        <AdminStatusBadge status={row.is_active ? 'active' : 'inactive'} />
      ),
    },
    {
      key: 'created_at',
      label: 'নিবন্ধন / সর্বশেষ লগইন',
      render: (row) => (
        <div className="space-y-0.5 text-xs text-app-muted">
          <p>নিবন্ধন: {formatAdminDateTimeBn(row.created_at)}</p>
          <p>লগইন: {formatAdminDateTimeBn(row.last_login_at)}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'কার্যক্রম',
      render: (row) => (
        <Link
          to={`/admin/users/${row.id}`}
          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-app-border bg-app-bg px-3 py-1 text-xs font-semibold text-brand-forest hover:border-brand-forest"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>বিস্তারিত</span>
        </Link>
      ),
    },
  ]

  return (
    <AdminLayout>
      <div className="space-y-5">
        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
          <h1 className="text-xl font-bold text-app-text">ব্যবহারকারী ব্যবস্থাপনা</h1>
          <p className="mt-1 text-xs text-app-muted sm:text-sm">
            নাম বা ইমেইল দিয়ে খুঁজুন, রোল/প্ল্যান অনুযায়ী ফিল্টার করুন এবং সক্রিয় বা নিষ্ক্রিয় করুন।
          </p>
        </section>

        <AdminFilters
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val)
            setPage(1)
          }}
          searchPlaceholder="নাম বা ইমেইল লিখুন..."
          onReset={resetFilters}
        >
          <select
            aria-label="রোল ফিল্টার"
            value={role}
            onChange={(e) => {
              setRole(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
          >
            <option value="">সব রোল</option>
            <option value="student">শিক্ষার্থী</option>
            <option value="admin">অ্যাডমিন</option>
          </select>

          <select
            aria-label="অবস্থা ফিল্টার"
            value={isActiveFilter}
            onChange={(e) => {
              setIsActiveFilter(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
          >
            <option value="">সব অবস্থা</option>
            <option value="true">সক্রিয়</option>
            <option value="false">নিষ্ক্রিয়</option>
          </select>

          <select
            aria-label="সাবস্ক্রিপশন প্ল্যান"
            value={plan}
            onChange={(e) => {
              setPlan(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
          >
            <option value="">সব প্ল্যান</option>
            <option value="FREE">Free</option>
            <option value="PRO">Pro</option>
          </select>

          <select
            aria-label="যাচাই ফিল্টার"
            value={isVerified}
            onChange={(e) => {
              setIsVerified(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
          >
            <option value="">ইমেইল যাচাই (সব)</option>
            <option value="true">যাচাইকৃত</option>
            <option value="false">অযাচাইকৃত</option>
          </select>

          <select
            aria-label="সাজানোর ক্রম"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [sb, so] = e.target.value.split(':')
              setSortBy(sb)
              setSortOrder(so)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
          >
            <option value="created_at:desc">নতুন নিবন্ধন আগে</option>
            <option value="created_at:asc">পুরোনো নিবন্ধন আগে</option>
            <option value="last_login_at:desc">সাম্প্রতিক লগইন আগে</option>
            <option value="last_login_at:asc">পুরোনো লগইন আগে</option>
          </select>
        </AdminFilters>

        {errorMessage ? (
          <div role="alert" className="rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error">
            {errorMessage}
          </div>
        ) : null}

        <AdminDataTable
          columns={columns}
          rows={data?.users || []}
          isLoading={isLoading}
          emptyMessage="নির্বাচিত ফিল্টারে কোনো ব্যবহারকারী পাওয়া যায়নি।"
        />

        <AdminPagination pagination={data?.pagination} onPageChange={setPage} />
      </div>
    </AdminLayout>
  )
}
