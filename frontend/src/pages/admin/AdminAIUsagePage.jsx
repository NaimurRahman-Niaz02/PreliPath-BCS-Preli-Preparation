import { useCallback, useEffect, useState } from 'react'
import { Eye, Sparkles, X } from 'lucide-react'
import AdminDataTable from '../../components/admin/AdminDataTable'
import AdminFilters from '../../components/admin/AdminFilters'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminPagination from '../../components/admin/AdminPagination'
import AdminStatCard from '../../components/admin/AdminStatCard'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import {
  getAdminAIInteractions,
  getAdminAIUsageOverview,
} from '../../services/api/adminService'
import { formatAdminDateTimeBn, formatAdminNumber } from '../../utils/adminFormat'

export default function AdminAIUsagePage({
  initialOverview = null,
  initialInteractions = null,
}) {
  const [overview, setOverview] = useState(initialOverview)
  const [interactions, setInteractions] = useState(initialInteractions)
  const [isLoading, setIsLoading] = useState(!initialInteractions)
  const [errorMessage, setErrorMessage] = useState('')

  const [search, setSearch] = useState('')
  const [provider, setProvider] = useState('')
  const [interactionType, setInteractionType] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)
  const [selectedItem, setSelectedItem] = useState(null)

  const loadData = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const [ovRes, listRes] = await Promise.all([
        getAdminAIUsageOverview({
          provider: provider || undefined,
          interaction_type: interactionType || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
        }),
        getAdminAIInteractions({
          q: search || undefined,
          provider: provider || undefined,
          interaction_type: interactionType || undefined,
          status: statusFilter || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          page,
          page_size: 20,
        }),
      ])
      setOverview(ovRes)
      setInteractions(listRes)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'AI ব্যবহার তথ্য লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [search, provider, interactionType, statusFilter, dateFrom, dateTo, page])

  useEffect(() => {
    if (initialOverview !== null && initialInteractions !== null) return
    loadData()
  }, [initialOverview, initialInteractions, loadData])

  const columns = [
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
      key: 'type',
      label: 'ধরন ও প্রোভাইডার',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-app-text">{row.interaction_type}</p>
          <p className="text-app-muted">
            {row.provider} {row.model ? `• ${row.model}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'tokens',
      label: 'টোকেন ও সময়',
      render: (row) => (
        <div className="text-xs text-app-muted">
          <p>মোট টোকেন: {formatAdminNumber(row.total_tokens ?? 0)}</p>
          <p>সময়: {row.processing_duration_ms ? `${formatAdminNumber(row.processing_duration_ms)} ms` : '—'}</p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'অবস্থা',
      render: (row) => <AdminStatusBadge status={row.status} />,
    },
    {
      key: 'created_at',
      label: 'তারিখ',
      render: (row) => formatAdminDateTimeBn(row.created_at),
    },
    {
      key: 'actions',
      label: 'বিস্তারিত',
      render: (row) => (
        <button
          type="button"
          onClick={() => setSelectedItem(row)}
          className="inline-flex min-h-[32px] items-center gap-1 rounded-xl border border-app-border bg-app-bg px-2.5 py-1 text-xs font-semibold text-brand-forest"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>মেটাডাটা</span>
        </button>
      ),
    },
  ]

  return (
    <AdminLayout>
      <div className="space-y-5">
        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
          <h1 className="text-xl font-bold text-app-text">AI ব্যবহার মনিটরিং</h1>
          <p className="mt-1 text-xs text-app-muted sm:text-sm">
            প্রশ্ন ব্যাখ্যা, দুর্বলতা বিশ্লেষণ ও স্টাডি প্ল্যান অনুরোধের নিরাপদ পরিসংখ্যান (মূল প্রম্পট বা গোপন তথ্য প্রদর্শিত হয় না)।
          </p>
        </section>

        {overview ? (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <AdminStatCard label="মোট অনুরোধ" value={formatAdminNumber(overview.total_requests)} icon={Sparkles} />
            <AdminStatCard label="সম্পন্ন / ব্যর্থ" value={`${formatAdminNumber(overview.completed_requests)} / ${formatAdminNumber(overview.failed_requests)}`} accent="sage" />
            <AdminStatCard label="প্রশ্ন ব্যাখ্যা" value={formatAdminNumber(overview.by_interaction_type?.explain_question)} />
            <AdminStatCard label="বিশ্লেষণ / প্ল্যান" value={`${formatAdminNumber(overview.by_interaction_type?.weakness_analysis)} / ${formatAdminNumber(overview.by_interaction_type?.study_strategy)}`} accent="maroon" />
            <AdminStatCard label="মোট টোকেন" value={formatAdminNumber(overview.tokens?.total_tokens)} />
          </section>
        ) : null}

        {errorMessage ? (
          <div role="alert" className="rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error">
            {errorMessage}
          </div>
        ) : null}

        <AdminFilters
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val)
            setPage(1)
          }}
          searchPlaceholder="ব্যবহারকারীর নাম বা ইমেইল..."
          onReset={() => {
            setSearch('')
            setProvider('')
            setInteractionType('')
            setStatusFilter('')
            setDateFrom('')
            setDateTo('')
            setPage(1)
          }}
        >
          <select
            aria-label="প্রোভাইডার"
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium"
          >
            <option value="">সব প্রোভাইডার</option>
            <option value="gemini">gemini</option>
            <option value="mock">mock</option>
          </select>

          <select
            aria-label="অনুরোধের ধরন"
            value={interactionType}
            onChange={(e) => {
              setInteractionType(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium"
          >
            <option value="">সব ধরন</option>
            <option value="explain_question">প্রশ্ন ব্যাখ্যা</option>
            <option value="weakness_analysis">দুর্বলতা বিশ্লেষণ</option>
            <option value="study_strategy">স্টাডি প্ল্যান</option>
          </select>

          <select
            aria-label="অবস্থা"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium"
          >
            <option value="">সব অবস্থা</option>
            <option value="completed">সম্পন্ন</option>
            <option value="failed">ব্যর্থ</option>
            <option value="pending">অপেক্ষমাণ</option>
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
          rows={interactions?.items || []}
          isLoading={isLoading}
          emptyMessage="কোনো AI অনুরোধ পাওয়া যায়নি।"
        />
        <AdminPagination pagination={interactions?.pagination} onPageChange={setPage} />

        {selectedItem ? (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          >
            <div className="w-full max-w-lg rounded-2xl border border-app-border bg-app-surface p-5 shadow-xl">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-app-text">নিরাপদ AI মেটাডাটা</h2>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="rounded-lg p-1 text-app-muted hover:bg-app-bg"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <pre className="mt-3 max-h-80 overflow-auto rounded-xl bg-app-bg p-3 text-xs text-app-text">
                {JSON.stringify(selectedItem.safe_metadata || {}, null, 2)}
              </pre>
            </div>
          </div>
        ) : null}
      </div>
    </AdminLayout>
  )
}
