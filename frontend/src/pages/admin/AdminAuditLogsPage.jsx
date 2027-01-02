import { useCallback, useEffect, useState } from 'react'
import { Lock } from 'lucide-react'
import AdminDataTable from '../../components/admin/AdminDataTable'
import AdminFilters from '../../components/admin/AdminFilters'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminPagination from '../../components/admin/AdminPagination'
import { getAdminAuditLogs } from '../../services/api/adminService'
import { formatAdminDateTimeBn } from '../../utils/adminFormat'

export default function AdminAuditLogsPage({ initialData = null }) {
  const [data, setData] = useState(initialData)
  const [isLoading, setIsLoading] = useState(!initialData)
  const [errorMessage, setErrorMessage] = useState('')

  const [actionFilter, setActionFilter] = useState('')
  const [entityType, setEntityType] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)

  const loadLogs = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const res = await getAdminAuditLogs({
        action: actionFilter || undefined,
        entity_type: entityType || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        page,
        page_size: 20,
      })
      setData(res)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'অডিট লগ লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [actionFilter, entityType, dateFrom, dateTo, page])

  useEffect(() => {
    if (initialData !== null) return
    loadLogs()
  }, [initialData, loadLogs])

  const columns = [
    {
      key: 'action',
      label: 'কার্যক্রম ও এন্টিটি',
      render: (row) => (
        <div>
          <p className="font-bold text-brand-forest">{row.action}</p>
          <p className="text-xs text-app-muted">
            {row.entity_type} {row.entity_id ? `• ${row.entity_id}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'actor',
      label: 'অ্যাডমিন',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-app-text">{row.actor_name || 'সিস্টেম'}</p>
          <p className="text-app-muted">{row.actor_email || '—'}</p>
        </div>
      ),
    },
    {
      key: 'details',
      label: 'বিস্তারিত পরিবর্তন',
      render: (row) => (
        <pre className="max-w-xs overflow-x-auto rounded-lg bg-app-bg p-2 text-[11px] text-app-text-secondary">
          {JSON.stringify(row.details || {}, null, 2)}
        </pre>
      ),
    },
    {
      key: 'created_at',
      label: 'সময় (Asia/Dhaka)',
      render: (row) => (
        <span className="text-xs text-app-muted">{formatAdminDateTimeBn(row.created_at)}</span>
      ),
    },
  ]

  return (
    <AdminLayout>
      <div className="space-y-5">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
          <div>
            <h1 className="text-xl font-bold text-app-text">অ্যাডমিন অডিট লগ</h1>
            <p className="mt-1 text-xs text-app-muted sm:text-sm">
              সকল প্রশাসনিক পরিবর্তনের অপরিবর্তনীয় ইতিহাস (সংশোধন বা মুছে ফেলা অনুমোদিত নয়)।
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-app-border bg-app-bg px-3 py-1 text-xs font-semibold text-app-muted">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>শুধু সংযোজনযোগ্য (Append-Only)</span>
          </span>
        </section>

        {errorMessage ? (
          <div role="alert" className="rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error">
            {errorMessage}
          </div>
        ) : null}

        <AdminFilters
          searchValue={actionFilter}
          onSearchChange={(val) => {
            setActionFilter(val)
            setPage(1)
          }}
          searchPlaceholder="অ্যাকশন নাম খুঁজুন (যেমন user_deactivated)..."
          onReset={() => {
            setActionFilter('')
            setEntityType('')
            setDateFrom('')
            setDateTo('')
            setPage(1)
          }}
        >
          <select
            aria-label="এন্টিটি ধরন"
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium"
          >
            <option value="">সব এন্টিটি</option>
            <option value="user">user</option>
            <option value="auth_session">auth_session</option>
            <option value="subject">subject</option>
            <option value="topic">topic</option>
            <option value="question">question</option>
            <option value="question_import_batch">question_import_batch</option>
            <option value="exam">exam</option>
            <option value="plan_entitlement">plan_entitlement</option>
            <option value="platform_setting">platform_setting</option>
          </select>

          <input
            type="date"
            aria-label="শুরুর তারিখ"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs"
          />
          <input
            type="date"
            aria-label="শেষ তারিখ"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs"
          />
        </AdminFilters>

        <AdminDataTable
          columns={columns}
          rows={data?.items || []}
          isLoading={isLoading}
          emptyMessage="কোনো অডিট লগ পাওয়া যায়নি।"
        />
        <AdminPagination pagination={data?.pagination} onPageChange={setPage} />
      </div>
    </AdminLayout>
  )
}
