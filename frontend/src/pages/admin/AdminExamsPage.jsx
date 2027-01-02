import { useCallback, useEffect, useState } from 'react'
import { Calendar, ClipboardList, Eye, Plus, Settings } from 'lucide-react'
import { Link } from 'react-router-dom'
import AdminDataTable from '../../components/admin/AdminDataTable'
import AdminFilters from '../../components/admin/AdminFilters'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminPagination from '../../components/admin/AdminPagination'
import AdminStatCard from '../../components/admin/AdminStatCard'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import { createAdminExam, getAdminExams } from '../../services/api/adminService'
import { formatAdminDateTimeBn, formatAdminNumber } from '../../utils/adminFormat'

export default function AdminExamsPage({ initialData = null }) {
  const [data, setData] = useState(initialData)
  const [isLoading, setIsLoading] = useState(!initialData)
  const [errorMessage, setErrorMessage] = useState('')

  const [search, setSearch] = useState('')
  const [modeCode, setModeCode] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [availabilityFilter, setAvailabilityFilter] = useState('')
  const [page, setPage] = useState(1)

  const [showForm, setShowForm] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [formState, setFormState] = useState({
    code: '',
    slug: '',
    title: '',
    title_bn: '',
    description: '',
    mode_code: 'full_mock',
    availability_type: 'on_demand',
    question_count_override: '',
    duration_seconds_override: '',
    scheduled_start_at: '',
  })

  const loadExams = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const res = await getAdminExams({
        q: search || undefined,
        mode_code: modeCode || undefined,
        status: statusFilter || undefined,
        availability_type: availabilityFilter || undefined,
        page,
        page_size: 20,
      })
      setData(res)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'পরীক্ষার তালিকা লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [search, modeCode, statusFilter, availabilityFilter, page])

  useEffect(() => {
    if (initialData !== null) return
    loadExams()
  }, [initialData, loadExams])

  const handleCreate = async (event) => {
    event.preventDefault()
    setIsSaving(true)
    setErrorMessage('')
    try {
      await createAdminExam({
        code: formState.code,
        slug: formState.slug,
        title: formState.title,
        title_bn: formState.title_bn,
        description: formState.description,
        mode_code: formState.mode_code,
        availability_type: formState.availability_type,
        question_count_override: formState.question_count_override
          ? Number(formState.question_count_override)
          : null,
        duration_seconds_override: formState.duration_seconds_override
          ? Number(formState.duration_seconds_override)
          : null,
        scheduled_start_at: formState.scheduled_start_at
          ? new Date(formState.scheduled_start_at).toISOString()
          : null,
      })
      setShowForm(false)
      setFormState({
        code: '',
        slug: '',
        title: '',
        title_bn: '',
        description: '',
        mode_code: 'full_mock',
        availability_type: 'on_demand',
        question_count_override: '',
        duration_seconds_override: '',
        scheduled_start_at: '',
      })
      await loadExams()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'পরীক্ষা তৈরি ব্যর্থ হয়েছে।')
    } finally {
      setIsSaving(false)
    }
  }

  const overview = data?.overview || {}
  const dailyCfg = data?.daily_schedule_config

  const columns = [
    {
      key: 'title',
      label: 'পরীক্ষা',
      render: (row) => (
        <div>
          <Link
            to={`/admin/exams/${row.id}`}
            className="font-bold text-app-text hover:text-brand-forest hover:underline"
          >
            {row.title_bn || row.title}
          </Link>
          <p className="text-xs text-app-muted">{row.title} ({row.slug})</p>
        </div>
      ),
    },
    {
      key: 'mode',
      label: 'মোড ও ধরন',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-app-text">{row.exam_mode?.name_bn}</p>
          <p className="text-app-muted">
            {row.availability_type === 'daily_scheduled' ? 'দৈনিক সময়সূচি' : 'অন-ডিমান্ড'}
          </p>
        </div>
      ),
    },
    {
      key: 'questions',
      label: 'প্রশ্ন ও প্রচেষ্টা',
      render: (row) => (
        <span className="text-xs">
          প্রশ্নপত্র: {formatAdminNumber(row.paper_question_count)} /{' '}
          {formatAdminNumber(row.exam_mode?.target_question_count)} • প্রচেষ্টা:{' '}
          {formatAdminNumber(row.attempts_count)}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'অবস্থা',
      render: (row) => <AdminStatusBadge status={row.status} />,
    },
    {
      key: 'dates',
      label: 'প্রকাশ / তৈরি',
      render: (row) => (
        <div className="text-xs text-app-muted">
          <p>{row.published_at ? `প্রকাশ: ${formatAdminDateTimeBn(row.published_at)}` : 'অপ্রকাশিত'}</p>
          <p>তৈরি: {formatAdminDateTimeBn(row.created_at)}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'কার্যক্রম',
      render: (row) => (
        <Link
          to={`/admin/exams/${row.id}`}
          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-app-border bg-app-bg px-3 py-1 text-xs font-semibold text-brand-forest hover:border-brand-forest"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>প্রশ্নপত্র ও বিস্তারিত</span>
        </Link>
      ),
    },
  ]

  return (
    <AdminLayout>
      <div className="space-y-5">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
          <div>
            <h1 className="text-xl font-bold text-app-text">পরীক্ষা ব্যবস্থাপনা</h1>
            <p className="mt-1 text-xs text-app-muted sm:text-sm">
              নতুন পরীক্ষা তৈরি, প্রশ্নপত্র প্রস্তুতকরণ, প্রকাশ এবং আর্কাইভ পরিচালনা করুন।
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((prev) => !prev)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>নতুন পরীক্ষা (খসড়া)</span>
          </button>
        </section>

        {overview ? (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <AdminStatCard label="মোট পরীক্ষা" value={formatAdminNumber(overview.total_exams)} icon={ClipboardList} />
            <AdminStatCard label="প্রকাশিত" value={formatAdminNumber(overview.published_exams)} accent="sage" />
            <AdminStatCard label="খসড়া" value={formatAdminNumber(overview.draft_exams)} />
            <AdminStatCard label="বাতিল" value={formatAdminNumber(overview.cancelled_exams)} accent="maroon" />
            <AdminStatCard label="আর্কাইভড" value={formatAdminNumber(overview.archived_exams)} />
            <AdminStatCard label="মোট প্রচেষ্টা" value={formatAdminNumber(overview.total_attempts)} accent="forest" />
          </section>
        ) : null}

        {dailyCfg ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-sage/35 bg-brand-cream/40 p-4 text-xs sm:text-sm">
            <div className="flex items-center gap-2.5">
              <Calendar className="h-4 w-4 shrink-0 text-brand-forest" aria-hidden="true" />
              <span>
                দৈনিক Quick Commute সময়সূচি: <strong>{dailyCfg.enabled ? 'সক্রিয়' : 'বন্ধ'}</strong> • সময়{' '}
                <strong>{dailyCfg.start_time}</strong> ({dailyCfg.timezone}) • দিগন্ত{' '}
                {formatAdminNumber(dailyCfg.horizon_days)} দিন
              </span>
            </div>
            <Link
              to="/admin/settings"
              className="inline-flex items-center gap-1 text-xs font-bold text-brand-forest hover:underline"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>সময়সূচি সম্পাদনা</span>
            </Link>
          </section>
        ) : null}

        {errorMessage ? (
          <div role="alert" className="rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error">
            {errorMessage}
          </div>
        ) : null}

        {showForm ? (
          <form
            onSubmit={handleCreate}
            className="space-y-4 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs"
          >
            <h2 className="text-base font-bold text-app-text">নতুন পরীক্ষা তৈরি (খসড়া হিসেবে সংরক্ষিত হবে)</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>কোড *</span>
                <input
                  required
                  value={formState.code}
                  onChange={(e) => setFormState((p) => ({ ...p, code: e.target.value }))}
                  placeholder="full-mock-03"
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>স্লাগ (Slug) *</span>
                <input
                  required
                  value={formState.slug}
                  onChange={(e) => setFormState((p) => ({ ...p, slug: e.target.value }))}
                  placeholder="full-mock-03"
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>পরীক্ষার মোড *</span>
                <select
                  value={formState.mode_code}
                  onChange={(e) => setFormState((p) => ({ ...p, mode_code: e.target.value }))}
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                >
                  {(data?.exam_modes || []).map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.name_bn} ({m.code})
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>প্রাপ্যতার ধরন *</span>
                <select
                  value={formState.availability_type}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, availability_type: e.target.value }))
                  }
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                >
                  <option value="on_demand">অন-ডিমান্ড</option>
                  <option value="daily_scheduled">দৈনিক নির্ধারিত</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>ইংরেজি শিরোনাম *</span>
                <input
                  required
                  value={formState.title}
                  onChange={(e) => setFormState((p) => ({ ...p, title: e.target.value }))}
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>বাংলা শিরোনাম *</span>
                <input
                  required
                  value={formState.title_bn}
                  onChange={(e) => setFormState((p) => ({ ...p, title_bn: e.target.value }))}
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-semibold text-app-text">
              <span>বিবরণ *</span>
              <textarea
                required
                rows={2}
                value={formState.description}
                onChange={(e) => setFormState((p) => ({ ...p, description: e.target.value }))}
                className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>প্রশ্ন সংখ্যা ওভাররাইড (ঐচ্ছিক)</span>
                <input
                  type="number"
                  min={1}
                  value={formState.question_count_override}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, question_count_override: e.target.value }))
                  }
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>সময়সীমা সেকেন্ড ওভাররাইড (ঐচ্ছিক)</span>
                <input
                  type="number"
                  min={60}
                  value={formState.duration_seconds_override}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, duration_seconds_override: e.target.value }))
                  }
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>নির্ধারিত শুরুর সময় (ঐচ্ছিক)</span>
                <input
                  type="datetime-local"
                  value={formState.scheduled_start_at}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, scheduled_start_at: e.target.value }))
                  }
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {isSaving ? 'তৈরি হচ্ছে...' : 'খসড়া সংরক্ষণ করুন'}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-app-border bg-app-bg px-4 py-2 text-xs font-semibold text-app-text"
              >
                বাতিল
              </button>
            </div>
          </form>
        ) : null}

        <AdminFilters
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val)
            setPage(1)
          }}
          searchPlaceholder="পরীক্ষার নাম বা স্লাগ খুঁজুন..."
          onReset={() => {
            setSearch('')
            setModeCode('')
            setStatusFilter('')
            setAvailabilityFilter('')
            setPage(1)
          }}
        >
          <select
            aria-label="পরীক্ষার মোড"
            value={modeCode}
            onChange={(e) => {
              setModeCode(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
          >
            <option value="">সব মোড</option>
            <option value="quick_commute">Quick Commute</option>
            <option value="full_mock">Full Mock</option>
          </select>

          <select
            aria-label="অবস্থা ফিল্টার"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
          >
            <option value="">সব অবস্থা</option>
            <option value="published">প্রকাশিত</option>
            <option value="draft">খসড়া</option>
            <option value="cancelled">বাতিল</option>
            <option value="archived">আর্কাইভড</option>
          </select>

          <select
            aria-label="প্রাপ্যতা ফিল্টার"
            value={availabilityFilter}
            onChange={(e) => {
              setAvailabilityFilter(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
          >
            <option value="">সব প্রাপ্যতা</option>
            <option value="daily_scheduled">দৈনিক নির্ধারিত</option>
            <option value="on_demand">অন-ডিমান্ড</option>
          </select>
        </AdminFilters>

        <AdminDataTable
          columns={columns}
          rows={data?.items || []}
          isLoading={isLoading}
          emptyMessage="কোনো পরীক্ষা পাওয়া যায়নি।"
        />
        <AdminPagination pagination={data?.pagination} onPageChange={setPage} />
      </div>
    </AdminLayout>
  )
}
