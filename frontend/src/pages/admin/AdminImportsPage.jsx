import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, FileCheck2, Loader2, UploadCloud } from 'lucide-react'
import AdminDataTable from '../../components/admin/AdminDataTable'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminPagination from '../../components/admin/AdminPagination'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import {
  commitAdminCsvImport,
  getAdminImportBatches,
  previewAdminCsvImport,
} from '../../services/api/adminService'
import { formatAdminDateTimeBn, formatAdminNumber } from '../../utils/adminFormat'

export default function AdminImportsPage({ initialBatches = null }) {
  const [selectedFile, setSelectedFile] = useState(null)
  const [sourceKey, setSourceKey] = useState('admin_csv')
  const [previewResult, setPreviewResult] = useState(null)
  const [commitResult, setCommitResult] = useState(null)
  const [isPreviewing, setIsPreviewing] = useState(false)
  const [isCommitting, setIsCommitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const [batchesData, setBatchesData] = useState(initialBatches)
  const [page, setPage] = useState(1)
  const [isLoadingBatches, setIsLoadingBatches] = useState(!initialBatches)

  const loadBatches = useCallback(async () => {
    setIsLoadingBatches(true)
    try {
      setBatchesData(await getAdminImportBatches({ page, page_size: 20 }))
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ইমপোর্ট ইতিহাস লোড করা যায়নি।'
      )
    } finally {
      setIsLoadingBatches(false)
    }
  }, [page])

  useEffect(() => {
    if (initialBatches !== null) return
    loadBatches()
  }, [initialBatches, loadBatches])

  const buildFormData = () => {
    const fd = new FormData()
    fd.append('file', selectedFile)
    fd.append('source_key', sourceKey.trim() || 'admin_csv')
    return fd
  }

  const handlePreview = async (event) => {
    event.preventDefault()
    if (!selectedFile) {
      setErrorMessage('অনুগ্রহ করে একটি .csv ফাইল নির্বাচন করুন।')
      return
    }
    setIsPreviewing(true)
    setErrorMessage('')
    setCommitResult(null)
    try {
      const res = await previewAdminCsvImport(buildFormData())
      setPreviewResult(res)
    } catch (err) {
      setPreviewResult(null)
      setErrorMessage(err instanceof Error ? err.message : 'CSV প্রিভিউ ব্যর্থ হয়েছে।')
    } finally {
      setIsPreviewing(false)
    }
  }

  const handleCommit = async () => {
    if (!selectedFile) return
    setIsCommitting(true)
    setErrorMessage('')
    try {
      const res = await commitAdminCsvImport(buildFormData())
      setCommitResult(res)
      setPreviewResult(null)
      setSelectedFile(null)
      await loadBatches()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'CSV ইমপোর্ট ব্যর্থ হয়েছে।')
    } finally {
      setIsCommitting(false)
    }
  }

  const columns = [
    {
      key: 'filename',
      label: 'ফাইল ও সোর্স',
      render: (row) => (
        <div>
          <p className="font-bold text-app-text">{row.filename}</p>
          <p className="text-xs text-app-muted">{row.source_key}</p>
        </div>
      ),
    },
    {
      key: 'counts',
      label: 'ফলাফল',
      render: (row) => (
        <span className="text-xs">
          মোট: {formatAdminNumber(row.total_rows)} • যুক্ত: {formatAdminNumber(row.inserted_rows)} • স্কিপ: {formatAdminNumber(row.skipped_rows)} • ব্যর্থ: {formatAdminNumber(row.failed_rows)}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'অবস্থা',
      render: (row) => <AdminStatusBadge status={row.status} />,
    },
    {
      key: 'created_at',
      label: 'তারিখ ও আপলোডার',
      render: (row) => (
        <div className="text-xs text-app-muted">
          <p>{formatAdminDateTimeBn(row.created_at)}</p>
          <p>{row.uploader_name || 'সিস্টেম/CLI'}</p>
        </div>
      ),
    },
  ]

  return (
    <AdminLayout>
      <div className="space-y-6">
        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
          <h1 className="text-xl font-bold text-app-text">CSV প্রশ্ন ইমপোর্ট ও ইতিহাস</h1>
          <p className="mt-1 text-xs text-app-muted sm:text-sm">
            ধাপ ১: ফাইল যাচাই ও প্রিভিউ দেখুন। ধাপ ২: নিশ্চিত করে ডেটাবেসে সংরক্ষণ করুন।
          </p>

          <form onSubmit={handlePreview} className="mt-4 flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-xs font-semibold text-app-text">
              <span>CSV ফাইল (সর্বোচ্চ ৫ মেগাবাইট)</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  setSelectedFile(e.target.files?.[0] || null)
                  setPreviewResult(null)
                  setCommitResult(null)
                }}
                className="block w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs"
              />
            </label>

            <label className="space-y-1 text-xs font-semibold text-app-text">
              <span>সোর্স কী (source_key)</span>
              <input
                value={sourceKey}
                onChange={(e) => setSourceKey(e.target.value)}
                className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium"
              />
            </label>

            <button
              type="submit"
              disabled={isPreviewing || !selectedFile}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {isPreviewing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>যাচাই ও প্রিভিউ দেখুন</span>
            </button>
          </form>
        </section>

        {errorMessage ? (
          <div role="alert" className="rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error">
            {errorMessage}
          </div>
        ) : null}

        {previewResult ? (
          <section className="space-y-4 rounded-2xl border border-brand-forest/35 bg-brand-cream/35 p-5 shadow-xs">
            <h2 className="text-base font-bold text-brand-forest">
              প্রিভিউ ফলাফল — {previewResult.filename}
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div className="rounded-xl border border-app-border bg-white p-3">
                <span className="text-app-muted">মোট সারি</span>
                <p className="mt-0.5 text-base font-bold">{formatAdminNumber(previewResult.total_rows)}</p>
              </div>
              <div className="rounded-xl border border-app-border bg-white p-3">
                <span className="text-app-muted">নতুন যুক্ত হবে</span>
                <p className="mt-0.5 text-base font-bold text-brand-forest">
                  {formatAdminNumber(previewResult.inserted_rows)}
                </p>
              </div>
              <div className="rounded-xl border border-app-border bg-white p-3">
                <span className="text-app-muted">ডুপ্লিকেট / স্কিপ</span>
                <p className="mt-0.5 text-base font-bold">{formatAdminNumber(previewResult.duplicate_rows)}</p>
              </div>
              <div className="rounded-xl border border-app-border bg-white p-3">
                <span className="text-app-muted">ত্রুটিপূর্ণ সারি</span>
                <p className="mt-0.5 text-base font-bold text-app-error">
                  {formatAdminNumber(previewResult.failed_rows)}
                </p>
              </div>
            </div>

            {previewResult.errors?.length > 0 ? (
              <div className="max-h-40 overflow-y-auto rounded-xl border border-app-error/25 bg-white p-3 text-xs text-app-error">
                {previewResult.errors.map((err, i) => (
                  <p key={`${err.row_number}-${i}`}>
                    সারি {err.row_number}: {err.reason}
                  </p>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isCommitting || previewResult.inserted_rows === 0}
                onClick={handleCommit}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <UploadCloud className="h-4 w-4" aria-hidden="true" />
                <span>{isCommitting ? 'ইমপোর্ট চলছে...' : 'নিশ্চিত করে ইমপোর্ট করুন'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewResult(null)}
                className="rounded-xl border border-app-border bg-white px-4 py-2 text-xs font-semibold text-app-text"
              >
                বাতিল
              </button>
            </div>
          </section>
        ) : null}

        {commitResult ? (
          <section className="flex items-center gap-2.5 rounded-2xl border border-brand-sage/45 bg-emerald-50 p-4 text-xs font-semibold text-brand-forest sm:text-sm">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              ইমপোর্ট সম্পন্ন হয়েছে: {formatAdminNumber(commitResult.inserted_rows)}টি নতুন প্রশ্ন যুক্ত, {formatAdminNumber(commitResult.skipped_rows)}টি স্কিপ এবং {formatAdminNumber(commitResult.failed_rows)}টি ব্যর্থ।
            </span>
          </section>
        ) : null}

        <section className="space-y-3">
          <h2 className="text-base font-bold text-app-text">ইমপোর্ট ব্যাচ ইতিহাস</h2>
          <AdminDataTable
            columns={columns}
            rows={batchesData?.items || []}
            isLoading={isLoadingBatches}
            emptyMessage="এখনো কোনো ইমপোর্ট ব্যাচ নেই।"
          />
          <AdminPagination pagination={batchesData?.pagination} onPageChange={setPage} />
        </section>
      </div>
    </AdminLayout>
  )
}
