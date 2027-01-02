import { useCallback, useEffect, useState } from 'react'
import {
  BookOpen,
  FileQuestion,
  FolderKanban,
  Loader2,
  Tags,
  UploadCloud,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import AdminDataTable from '../../components/admin/AdminDataTable'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminStatCard from '../../components/admin/AdminStatCard'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import { getAdminQuestionBankOverview } from '../../services/api/adminService'
import { formatAdminDateTimeBn, formatAdminNumber } from '../../utils/adminFormat'

export default function AdminQuestionBankPage({ initialData = null }) {
  const [data, setData] = useState(initialData)
  const [isLoading, setIsLoading] = useState(!initialData)
  const [errorMessage, setErrorMessage] = useState('')

  const loadData = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      setData(await getAdminQuestionBankOverview())
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'প্রশ্নব্যাংক তথ্য লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (initialData !== null) return
    loadData()
  }, [initialData, loadData])

  const subjectColumns = [
    {
      key: 'name',
      label: 'বিষয়',
      render: (row) => (
        <div>
          <p className="font-bold text-app-text">{row.name_bn || row.name}</p>
          <p className="text-xs text-app-muted">{row.name} ({row.slug})</p>
        </div>
      ),
    },
    {
      key: 'topic_count',
      label: 'টপিক',
      render: (row) => formatAdminNumber(row.topic_count),
    },
    {
      key: 'active_questions',
      label: 'সক্রিয় প্রশ্ন',
      render: (row) => formatAdminNumber(row.active_questions),
    },
    {
      key: 'inactive_questions',
      label: 'নিষ্ক্রিয় প্রশ্ন',
      render: (row) => formatAdminNumber(row.inactive_questions),
    },
    {
      key: 'is_active',
      label: 'অবস্থা',
      render: (row) => (
        <AdminStatusBadge status={row.is_active ? 'active' : 'inactive'} />
      ),
    },
  ]

  return (
    <AdminLayout>
      <div className="space-y-6">
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
          <div>
            <h1 className="text-xl font-bold text-app-text">প্রশ্নব্যাংক ব্যবস্থাপনা</h1>
            <p className="mt-1 text-xs text-app-muted sm:text-sm">
              বিষয়, টপিক, MCQ প্রশ্ন ও CSV ইমপোর্ট ইতিহাস পরিচালনা করুন।
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/admin/question-bank/subjects"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-app-border bg-app-bg px-3.5 py-1.5 text-xs font-semibold text-app-text hover:border-brand-forest"
            >
              <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
              <span>বিষয়</span>
            </Link>
            <Link
              to="/admin/question-bank/topics"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-app-border bg-app-bg px-3.5 py-1.5 text-xs font-semibold text-app-text hover:border-brand-forest"
            >
              <Tags className="h-3.5 w-3.5" aria-hidden="true" />
              <span>টপিক</span>
            </Link>
            <Link
              to="/admin/question-bank/questions"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-forest px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-forest/90"
            >
              <FileQuestion className="h-3.5 w-3.5" aria-hidden="true" />
              <span>প্রশ্ন তালিকা</span>
            </Link>
            <Link
              to="/admin/question-bank/imports"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-maroon px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-maroon/90"
            >
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              <span>CSV ইমপোর্ট</span>
            </Link>
          </div>
        </section>

        {errorMessage ? (
          <div role="alert" className="rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error">
            {errorMessage}
          </div>
        ) : null}

        {isLoading && !data ? (
          <div className="flex min-h-[180px] items-center justify-center gap-2 rounded-2xl border border-app-border bg-app-surface p-6 text-sm text-app-muted">
            <Loader2 className="h-5 w-5 animate-spin text-brand-forest" aria-hidden="true" />
            <span>লোড হচ্ছে...</span>
          </div>
        ) : data ? (
          <>
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <AdminStatCard
                label="সক্রিয় প্রশ্ন"
                value={formatAdminNumber(data.active_questions)}
                sub={`নিষ্ক্রিয়: ${formatAdminNumber(data.inactive_questions)}`}
                icon={BookOpen}
              />
              <AdminStatCard
                label="মোট বিষয়"
                value={formatAdminNumber(data.total_subjects)}
                sub={`সক্রিয়: ${formatAdminNumber(data.active_subjects)}`}
                icon={FolderKanban}
                accent="sage"
              />
              <AdminStatCard
                label="মোট টপিক"
                value={formatAdminNumber(data.total_topics)}
                sub={`সক্রিয়: ${formatAdminNumber(data.active_topics)}`}
                icon={Tags}
                accent="forest"
              />
              <AdminStatCard
                label="CSV ইমপোর্ট ব্যাচ"
                value={formatAdminNumber(data.import_batches_count)}
                sub="ঐতিহাসিক ইমপোর্ট রেকর্ড"
                icon={UploadCloud}
                accent="maroon"
              />
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-bold text-app-text">বিষয়ভিত্তিক পরিসংখ্যান</h2>
              <AdminDataTable
                columns={subjectColumns}
                rows={data.subjects_breakdown || []}
                emptyMessage="কোনো বিষয় পাওয়া যায়নি।"
              />
            </section>

            <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-app-text">সাম্প্রতিক ইমপোর্ট ইতিহাস</h2>
                <Link
                  to="/admin/question-bank/imports"
                  className="text-xs font-semibold text-brand-forest hover:underline"
                >
                  সব ইমপোর্ট দেখুন →
                </Link>
              </div>
              {(data.recent_imports || []).length === 0 ? (
                <p className="mt-3 text-xs text-app-muted">কোনো ইমপোর্ট রেকর্ড নেই।</p>
              ) : (
                <ul className="mt-3 divide-y divide-app-border text-xs">
                  {data.recent_imports.map((b) => (
                    <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <p className="font-semibold text-app-text">
                          {b.filename} ({b.source_key})
                        </p>
                        <p className="text-app-muted">
                          মোট: {formatAdminNumber(b.total_rows)} • নতুন:{' '}
                          {formatAdminNumber(b.inserted_rows)} • স্কিপ:{' '}
                          {formatAdminNumber(b.skipped_rows)} • ব্যর্থ:{' '}
                          {formatAdminNumber(b.failed_rows)} • {formatAdminDateTimeBn(b.created_at)}
                        </p>
                      </div>
                      <AdminStatusBadge status={b.status} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}
      </div>
    </AdminLayout>
  )
}
