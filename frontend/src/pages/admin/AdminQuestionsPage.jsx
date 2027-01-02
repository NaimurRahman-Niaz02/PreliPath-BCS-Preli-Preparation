import { useCallback, useEffect, useState } from 'react'
import { Edit2, Eye, Plus, X } from 'lucide-react'
import AdminDataTable from '../../components/admin/AdminDataTable'
import AdminFilters from '../../components/admin/AdminFilters'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminPagination from '../../components/admin/AdminPagination'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import {
  createAdminQuestion,
  getAdminQuestionDetail,
  getAdminQuestions,
  getAdminSubjects,
  getAdminTopics,
  updateAdminQuestion,
} from '../../services/api/adminService'
import { formatAdminNumber } from '../../utils/adminFormat'

const EMPTY_QUESTION_FORM = {
  subject_id: '',
  topic_id: '',
  question_number: '',
  question_text: '',
  option_a: '',
  option_b: '',
  option_c: '',
  option_d: '',
  correct_option: 'A',
  explanation: '',
  language: 'bn',
  difficulty: '',
  exam_name: '',
  exam_year: '',
  is_active: true,
}

export default function AdminQuestionsPage({ initialData = null }) {
  const [subjects, setSubjects] = useState([])
  const [topics, setTopics] = useState([])
  const [data, setData] = useState(initialData)
  const [isLoading, setIsLoading] = useState(!initialData)
  const [errorMessage, setErrorMessage] = useState('')

  const [search, setSearch] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [topicId, setTopicId] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [isActiveFilter, setIsActiveFilter] = useState('')
  const [page, setPage] = useState(1)

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState(null)
  const [formState, setFormState] = useState(EMPTY_QUESTION_FORM)
  const [isSaving, setIsSaving] = useState(false)
  const [detailModal, setDetailModal] = useState(null)

  const loadMeta = useCallback(async () => {
    try {
      const [subRes, topRes] = await Promise.all([
        getAdminSubjects(),
        getAdminTopics(),
      ])
      setSubjects(Array.isArray(subRes?.items) ? subRes.items : [])
      setTopics(Array.isArray(topRes?.items) ? topRes.items : [])
    } catch {
      // Metadata load handled gracefully
    }
  }, [])

  const loadQuestions = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const res = await getAdminQuestions({
        q: search || undefined,
        subject_id: subjectId || undefined,
        topic_id: topicId || undefined,
        difficulty: difficulty || undefined,
        is_active: isActiveFilter === '' ? undefined : isActiveFilter,
        page,
        page_size: 20,
      })
      setData(res)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'প্রশ্ন তালিকা লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [search, subjectId, topicId, difficulty, isActiveFilter, page])

  useEffect(() => {
    if (initialData !== null) return
    loadMeta()
    loadQuestions()
  }, [initialData, loadMeta, loadQuestions])

  const filteredFilterTopics = subjectId
    ? topics.filter((t) => t.subject_id === subjectId)
    : topics
  const filteredFormTopics = formState.subject_id
    ? topics.filter((t) => t.subject_id === formState.subject_id)
    : []

  const openCreate = () => {
    const firstSubId = subjects[0]?.id || ''
    const firstTopicId = topics.find((t) => t.subject_id === firstSubId)?.id || ''
    setEditing(null)
    setFormState({
      ...EMPTY_QUESTION_FORM,
      subject_id: firstSubId,
      topic_id: firstTopicId,
    })
    setShowForm(true)
  }

  const openEdit = (row) => {
    setEditing(row)
    setFormState({
      subject_id: row.subject_id,
      topic_id: row.topic_id,
      question_number: row.question_number ?? '',
      question_text: row.question_text || '',
      option_a: row.option_a || '',
      option_b: row.option_b || '',
      option_c: row.option_c || '',
      option_d: row.option_d || '',
      correct_option: row.correct_option || 'A',
      explanation: row.explanation || '',
      language: row.language || 'bn',
      difficulty: row.difficulty || '',
      exam_name: row.exam_name || '',
      exam_year: row.exam_year ?? '',
      is_active: Boolean(row.is_active),
    })
    setShowForm(true)
  }

  const openDetail = async (row) => {
    try {
      const detail = await getAdminQuestionDetail(row.id)
      setDetailModal(detail)
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'প্রশ্নের বিবরণ পাওয়া যায়নি।')
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setIsSaving(true)
    setErrorMessage('')
    try {
      const payload = {
        subject_id: formState.subject_id,
        topic_id: formState.topic_id,
        question_number: formState.question_number ? Number(formState.question_number) : null,
        question_text: formState.question_text,
        option_a: formState.option_a,
        option_b: formState.option_b,
        option_c: formState.option_c,
        option_d: formState.option_d,
        correct_option: formState.correct_option,
        explanation: formState.explanation || null,
        language: formState.language || null,
        difficulty: formState.difficulty || null,
        exam_name: formState.exam_name || null,
        exam_year: formState.exam_year ? Number(formState.exam_year) : null,
        is_active: Boolean(formState.is_active),
      }
      if (editing) {
        await updateAdminQuestion(editing.id, payload)
      } else {
        await createAdminQuestion(payload)
      }
      setShowForm(false)
      await loadQuestions()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'প্রশ্ন সংরক্ষণ ব্যর্থ হয়েছে।')
    } finally {
      setIsSaving(false)
    }
  }

  const toggleActive = async (row) => {
    setErrorMessage('')
    try {
      await updateAdminQuestion(row.id, { is_active: !row.is_active })
      await loadQuestions()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'অবস্থা পরিবর্তন ব্যর্থ হয়েছে।')
    }
  }

  const columns = [
    {
      key: 'question_text',
      label: 'প্রশ্ন',
      render: (row) => (
        <div className="max-w-md space-y-1">
          <p className="line-clamp-2 font-semibold text-app-text">
            #{formatAdminNumber(row.question_number)} • {row.question_text}
          </p>
          <p className="text-xs text-app-muted">
            {row.subject_name_bn || row.subject_name} / {row.topic_name_bn || row.topic_name}
          </p>
        </div>
      ),
    },
    {
      key: 'correct_option',
      label: 'উত্তর ও ধরন',
      render: (row) => (
        <div className="text-xs">
          <p className="font-bold text-brand-forest">উত্তর: {row.correct_option}</p>
          <p className="text-app-muted">
            {row.exam_name ? `${row.exam_name} ${row.exam_year || ''}` : row.difficulty || '—'}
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
      key: 'actions',
      label: 'কার্যক্রম',
      render: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => openDetail(row)}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-xl border border-app-border bg-app-bg px-2.5 py-1 text-xs font-semibold text-app-text"
          >
            <Eye className="h-3 w-3" aria-hidden="true" />
            <span>দেখুন</span>
          </button>
          <button
            type="button"
            onClick={() => openEdit(row)}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-xl border border-app-border bg-white px-2.5 py-1 text-xs font-semibold text-brand-forest"
          >
            <Edit2 className="h-3 w-3" aria-hidden="true" />
            <span>সম্পাদনা</span>
          </button>
          <button
            type="button"
            onClick={() => toggleActive(row)}
            className="inline-flex min-h-[32px] items-center rounded-xl border border-app-border bg-white px-2.5 py-1 text-xs font-semibold text-brand-maroon"
          >
            {row.is_active ? 'নিষ্ক্রিয়' : 'সক্রিয়'}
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
            <h1 className="text-xl font-bold text-app-text">প্রশ্ন তালিকা</h1>
            <p className="mt-1 text-xs text-app-muted sm:text-sm">
              নতুন MCQ প্রশ্ন তৈরি ও সম্পাদনা করুন (ঐতিহাসিক পরীক্ষা ও ভুলের খাতার স্ন্যাপশট অক্ষুণ্ণ রেখে)।
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>নতুন প্রশ্ন যোগ করুন</span>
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
              {editing ? 'প্রশ্ন সম্পাদনা' : 'নতুন প্রশ্ন তৈরি'}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>বিষয় *</span>
                <select
                  required
                  value={formState.subject_id}
                  onChange={(e) => {
                    const nextSub = e.target.value
                    const firstTop = topics.find((t) => t.subject_id === nextSub)?.id || ''
                    setFormState((p) => ({
                      ...p,
                      subject_id: nextSub,
                      topic_id: firstTop,
                    }))
                  }}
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
                <span>টপিক *</span>
                <select
                  required
                  value={formState.topic_id}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, topic_id: e.target.value }))
                  }
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                >
                  <option value="">টপিক নির্বাচন করুন</option>
                  {filteredFormTopics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name_bn || t.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>প্রশ্ন নম্বর (ঐচ্ছিক)</span>
                <input
                  type="number"
                  min={1}
                  value={formState.question_number}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, question_number: e.target.value }))
                  }
                  placeholder="স্বয়ংক্রিয়"
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-semibold text-app-text">
              <span>প্রশ্নের বিবরণ *</span>
              <textarea
                required
                rows={3}
                value={formState.question_text}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, question_text: e.target.value }))
                }
                className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {['a', 'b', 'c', 'd'].map((opt) => (
                <label key={opt} className="space-y-1 text-xs font-semibold text-app-text">
                  <span>অপশন {opt.toUpperCase()} *</span>
                  <input
                    required
                    value={formState[`option_${opt}`]}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, [`option_${opt}`]: e.target.value }))
                    }
                    className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>সঠিক উত্তর *</span>
                <select
                  value={formState.correct_option}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, correct_option: e.target.value }))
                  }
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                >
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                  <option value="D">D</option>
                </select>
              </label>

              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>কঠিনতা (Difficulty)</span>
                <input
                  value={formState.difficulty}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, difficulty: e.target.value }))
                  }
                  placeholder="medium"
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>

              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>পরীক্ষার নাম</span>
                <input
                  value={formState.exam_name}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, exam_name: e.target.value }))
                  }
                  placeholder="46th BCS"
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>

              <label className="space-y-1 text-xs font-semibold text-app-text">
                <span>পরীক্ষার বছর</span>
                <input
                  type="number"
                  min={1970}
                  max={2100}
                  value={formState.exam_year}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, exam_year: e.target.value }))
                  }
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-semibold text-app-text">
              <span>ব্যাখ্যা (Explanation)</span>
              <textarea
                rows={2}
                value={formState.explanation}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, explanation: e.target.value }))
                }
                className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
              />
            </label>

            <div className="flex flex-wrap items-center gap-3">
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
          onSearchChange={(val) => {
            setSearch(val)
            setPage(1)
          }}
          searchPlaceholder="প্রশ্ন, অপশন বা ব্যাখ্যায় খুঁজুন..."
          onReset={() => {
            setSearch('')
            setSubjectId('')
            setTopicId('')
            setDifficulty('')
            setIsActiveFilter('')
            setPage(1)
          }}
        >
          <select
            aria-label="বিষয় ফিল্টার"
            value={subjectId}
            onChange={(e) => {
              setSubjectId(e.target.value)
              setTopicId('')
              setPage(1)
            }}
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
            aria-label="টপিক ফিল্টার"
            value={topicId}
            onChange={(e) => {
              setTopicId(e.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-text"
          >
            <option value="">সব টপিক</option>
            {filteredFilterTopics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name_bn || t.name}
              </option>
            ))}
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
        </AdminFilters>

        <AdminDataTable
          columns={columns}
          rows={data?.items || []}
          isLoading={isLoading}
          emptyMessage="কোনো প্রশ্ন পাওয়া যায়নি।"
        />
        <AdminPagination pagination={data?.pagination} onPageChange={setPage} />

        {detailModal ? (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          >
            <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-app-border bg-app-surface p-5 shadow-xl sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-base font-bold text-app-text">প্রশ্নের বিস্তারিত</h2>
                <button
                  type="button"
                  onClick={() => setDetailModal(null)}
                  className="rounded-lg p-1 text-app-muted hover:bg-app-bg"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-3 text-sm font-bold text-app-text">{detailModal.question_text}</p>
              <ul className="mt-3 space-y-1.5 text-xs sm:text-sm">
                {['A', 'B', 'C', 'D'].map((opt) => (
                  <li
                    key={opt}
                    className={`rounded-xl border p-2.5 ${
                      detailModal.correct_option === opt
                        ? 'border-brand-forest bg-emerald-50 font-semibold text-brand-forest'
                        : 'border-app-border bg-app-bg'
                    }`}
                  >
                    {opt}. {detailModal[`option_${opt.toLowerCase()}`]}
                  </li>
                ))}
              </ul>
              {detailModal.explanation ? (
                <p className="mt-3 rounded-xl bg-brand-cream/40 p-3 text-xs text-app-text">
                  ব্যাখ্যা: {detailModal.explanation}
                </p>
              ) : null}
              <p className="mt-3 text-[11px] text-app-muted">
                ঐতিহাসিক পরীক্ষা স্ন্যাপশট: {formatAdminNumber(detailModal.historical_attempt_snapshots)} • ভুলের খাতা স্ন্যাপশট: {formatAdminNumber(detailModal.mistake_vault_snapshots)}
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </AdminLayout>
  )
}
