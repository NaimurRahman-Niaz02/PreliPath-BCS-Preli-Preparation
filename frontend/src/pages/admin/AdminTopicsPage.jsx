import { useCallback, useEffect, useState } from 'react'
import { Edit2, Plus } from 'lucide-react'
import AdminDataTable from '../../components/admin/AdminDataTable'
import AdminFilters from '../../components/admin/AdminFilters'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import {
  createAdminTopic,
  getAdminSubjects,
  getAdminTopics,
  updateAdminTopic,
} from '../../services/api/adminService'
import { formatAdminNumber } from '../../utils/adminFormat'

export default function AdminTopicsPage({ initialItems = null, initialSubjects = null }) {
  const [subjects, setSubjects] = useState(initialSubjects || [])
  const [items, setItems] = useState(initialItems || [])
  const [subjectIdFilter, setSubjectIdFilter] = useState('')
  const [search, setSearch] = useState('')
  const [isActiveFilter, setIsActiveFilter] = useState('')
  const [isLoading, setIsLoading] = useState(initialItems === null)
  const [errorMessage, setErrorMessage] = useState('')

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState(null)
  const [formState, setFormState] = useState({
    subject_id: '',
    name: '',
    name_bn: '',
    slug: '',
    is_active: true,
  })
  const [isSaving, setIsSaving] = useState(false)

  const loadData = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const [topicsRes, subjectsRes] = await Promise.all([
        getAdminTopics({
          subject_id: subjectIdFilter || undefined,
          q: search || undefined,
          is_active: isActiveFilter === '' ? undefined : isActiveFilter,
        }),
        getAdminSubjects(),
      ])
      setItems(Array.isArray(topicsRes?.items) ? topicsRes.items : [])
      setSubjects(Array.isArray(subjectsRes?.items) ? subjectsRes.items : [])
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'টপিক তালিকা লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [subjectIdFilter, search, isActiveFilter])

  useEffect(() => {
    if (initialItems !== null) return
    loadData()
  }, [initialItems, loadData])

  const openCreate = () => {
    setEditing(null)
    setFormState({
      subject_id: subjects[0]?.id || '',
      name: '',
      name_bn: '',
      slug: '',
      is_active: true,
    })
    setShowForm(true)
  }

  const openEdit = (row) => {
    setEditing(row)
    setFormState({
      subject_id: row.subject_id || '',
      name: row.name || '',
      name_bn: row.name_bn || '',
      slug: row.slug || '',
      is_active: Boolean(row.is_active),
    })
    setShowForm(true)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setIsSaving(true)
    setErrorMessage('')
    try {
      const payload = {
        subject_id: formState.subject_id,
        name: formState.name,
        name_bn: formState.name_bn || null,
        slug: formState.slug,
        is_active: Boolean(formState.is_active),
      }
      if (editing) {
        await updateAdminTopic(editing.id, payload)
      } else {
        await createAdminTopic(payload)
      }
      setShowForm(false)
      await loadData()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ হয়েছে।')
    } finally {
      setIsSaving(false)
    }
  }

  const toggleActive = async (row) => {
    setErrorMessage('')
    try {
      await updateAdminTopic(row.id, { is_active: !row.is_active })
      await loadData()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'অবস্থা পরিবর্তন ব্যর্থ হয়েছে।')
    }
  }

  const columns = [
    {
      key: 'name',
      label: 'টপিক',
      render: (row) => (
        <div>
          <p className="font-bold text-app-text">{row.name_bn || row.name}</p>
          <p className="text-xs text-app-muted">{row.name} ({row.slug})</p>
        </div>
      ),
    },
    {
      key: 'subject',
      label: 'বিষয়',
      render: (row) => row.subject_name_bn || row.subject_name || '—',
    },
    {
      key: 'questions',
      label: 'প্রশ্ন',
      render: (row) =>
        `${formatAdminNumber(row.active_questions)} সক্রিয় / ${formatAdminNumber(row.total_questions)} মোট`,
    },
    {
      key: 'is_active',
      label: 'অবস্থা',
      render: (row) => (
        <AdminStatusBadge status={row.is_active ? 'active' : 'inactive'} />
      ),
    },
    {
      key: 'actions',
      label: 'কার্যক্রম',
      render: (row) => (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openEdit(row)}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-xl border border-app-border bg-app-bg px-2.5 py-1 text-xs font-semibold text-app-text hover:border-brand-forest"
          >
            <Edit2 className="h-3 w-3" aria-hidden="true" />
            <span>সম্পাদনা</span>
          </button>
          <button
            type="button"
            onClick={() => toggleActive(row)}
            className="inline-flex min-h-[32px] items-center rounded-xl border border-app-border bg-white px-2.5 py-1 text-xs font-semibold text-brand-maroon hover:bg-app-bg"
          >
            {row.is_active ? 'নিষ্ক্রিয় করুন' : 'সক্রিয় করুন'}
          </button>
        </div>
      ),
    },
  ]

  return (
    <AdminLayout>
      <div className="space-y-5">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
          <div>
            <h1 className="text-xl font-bold text-app-text">টপিক ব্যবস্থাপনা</h1>
            <p className="mt-1 text-xs text-app-muted sm:text-sm">
              বিষয় অনুযায়ী টপিক তৈরি, সম্পাদনা ও সক্রিয়/নিষ্ক্রিয় করুন।
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>নতুন টপিক</span>
          </button>
        </section>

        {errorMessage ? (
          <div role="alert" className="rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error">
            {errorMessage}
          </div>
        ) : null}

        {showForm ? (
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs"
          >
            <h2 className="text-base font-bold text-app-text">
              {editing ? 'টপিক সম্পাদনা' : 'নতুন টপিক তৈরি'}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>বিষয় *</span>
                <select
                  required
                  value={formState.subject_id}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, subject_id: e.target.value }))
                  }
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                >
                  <option value="">বিষয় নির্বাচন করুন</option>
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name_bn || sub.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>টপিকের ইংরেজি নাম *</span>
                <input
                  required
                  value={formState.name}
                  onChange={(e) => setFormState((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>বাংলা নাম</span>
                <input
                  value={formState.name_bn}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, name_bn: e.target.value }))
                  }
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>স্লাগ (Slug) *</span>
                <input
                  required
                  value={formState.slug}
                  onChange={(e) => setFormState((p) => ({ ...p, slug: e.target.value }))}
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-app-text">
              <input
                type="checkbox"
                checked={formState.is_active}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, is_active: e.target.checked }))
                }
              />
              <span>সক্রিয় টপিক</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {isSaving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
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
          onSearchChange={setSearch}
          searchPlaceholder="টপিক খুঁজুন..."
          onReset={() => {
            setSearch('')
            setSubjectIdFilter('')
            setIsActiveFilter('')
          }}
        >
          <select
            aria-label="বিষয় ফিল্টার"
            value={subjectIdFilter}
            onChange={(e) => setSubjectIdFilter(e.target.value)}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
          >
            <option value="">সব বিষয়</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name_bn || sub.name}
              </option>
            ))}
          </select>

          <select
            aria-label="অবস্থা ফিল্টার"
            value={isActiveFilter}
            onChange={(e) => setIsActiveFilter(e.target.value)}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
          >
            <option value="">সব অবস্থা</option>
            <option value="true">সক্রিয়</option>
            <option value="false">নিষ্ক্রিয়</option>
          </select>
        </AdminFilters>

        <AdminDataTable
          columns={columns}
          rows={items}
          isLoading={isLoading}
          emptyMessage="কোনো টপিক পাওয়া যায়নি।"
        />
      </div>
    </AdminLayout>
  )
}
