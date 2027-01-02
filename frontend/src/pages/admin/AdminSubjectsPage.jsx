import { useCallback, useEffect, useState } from 'react'
import { Edit2, Plus } from 'lucide-react'
import AdminDataTable from '../../components/admin/AdminDataTable'
import AdminFilters from '../../components/admin/AdminFilters'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import {
  createAdminSubject,
  getAdminSubjects,
  updateAdminSubject,
} from '../../services/api/adminService'
import { formatAdminNumber } from '../../utils/adminFormat'

export default function AdminSubjectsPage({ initialItems = null }) {
  const [search, setSearch] = useState('')
  const [isActiveFilter, setIsActiveFilter] = useState('')
  const [items, setItems] = useState(initialItems || [])
  const [isLoading, setIsLoading] = useState(initialItems === null)
  const [errorMessage, setErrorMessage] = useState('')

  const [editing, setEditing] = useState(null)
  const [formState, setFormState] = useState({
    name: '',
    name_bn: '',
    slug: '',
    display_order: 0,
    is_active: true,
  })
  const [showForm, setShowForm] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const loadSubjects = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const res = await getAdminSubjects({
        q: search || undefined,
        is_active: isActiveFilter === '' ? undefined : isActiveFilter,
      })
      setItems(Array.isArray(res?.items) ? res.items : [])
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'বিষয় তালিকা লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [search, isActiveFilter])

  useEffect(() => {
    if (initialItems !== null) return
    loadSubjects()
  }, [initialItems, loadSubjects])

  const openCreate = () => {
    setEditing(null)
    setFormState({ name: '', name_bn: '', slug: '', display_order: 0, is_active: true })
    setShowForm(true)
  }

  const openEdit = (row) => {
    setEditing(row)
    setFormState({
      name: row.name || '',
      name_bn: row.name_bn || '',
      slug: row.slug || '',
      display_order: Number(row.display_order || 0),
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
        name: formState.name,
        name_bn: formState.name_bn || null,
        slug: formState.slug,
        display_order: Number(formState.display_order || 0),
        is_active: Boolean(formState.is_active),
      }
      if (editing) {
        await updateAdminSubject(editing.id, payload)
      } else {
        await createAdminSubject(payload)
      }
      setShowForm(false)
      await loadSubjects()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ হয়েছে।')
    } finally {
      setIsSaving(false)
    }
  }

  const toggleActive = async (row) => {
    setErrorMessage('')
    try {
      await updateAdminSubject(row.id, { is_active: !row.is_active })
      await loadSubjects()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'অবস্থা পরিবর্তন ব্যর্থ হয়েছে।')
    }
  }

  const columns = [
    {
      key: 'name',
      label: 'বিষয়',
      render: (row) => (
        <div>
          <p className="font-bold text-app-text">{row.name_bn || row.name}</p>
          <p className="text-xs text-app-muted">{row.name} • {row.slug}</p>
        </div>
      ),
    },
    {
      key: 'display_order',
      label: 'ক্রম',
      render: (row) => formatAdminNumber(row.display_order),
    },
    {
      key: 'counts',
      label: 'টপিক / প্রশ্ন',
      render: (row) =>
        `${formatAdminNumber(row.topic_count)} টপিক • ${formatAdminNumber(row.active_questions)} সক্রিয়`,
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
            <h1 className="text-xl font-bold text-app-text">বিষয় ব্যবস্থাপনা</h1>
            <p className="mt-1 text-xs text-app-muted sm:text-sm">
              নতুন বিষয় যোগ করুন, বাংলা/ইংরেজি নাম ও প্রদর্শনের ক্রম সম্পাদনা করুন।
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white hover:bg-brand-forest/90"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>নতুন বিষয়</span>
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
              {editing ? 'বিষয় সম্পাদনা করুন' : 'নতুন বিষয় তৈরি করুন'}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>ইংরেজি নাম *</span>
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
                  onChange={(e) => setFormState((p) => ({ ...p, name_bn: e.target.value }))}
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>স্লাগ (Slug) *</span>
                <input
                  required
                  value={formState.slug}
                  onChange={(e) => setFormState((p) => ({ ...p, slug: e.target.value }))}
                  placeholder="bangladesh-affairs"
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>প্রদর্শনের ক্রম</span>
                <input
                  type="number"
                  value={formState.display_order}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, display_order: e.target.value }))
                  }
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
              <span>সক্রিয় বিষয়</span>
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
          searchPlaceholder="বিষয় বা স্লাগ খুঁজুন..."
          onReset={() => {
            setSearch('')
            setIsActiveFilter('')
          }}
        >
          <select
            aria-label="বিষয় অবস্থা"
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
          emptyMessage="কোনো বিষয় পাওয়া যায়নি।"
        />
      </div>
    </AdminLayout>
  )
}
