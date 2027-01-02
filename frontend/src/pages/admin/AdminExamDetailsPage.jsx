import { useCallback, useEffect, useState } from 'react'
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import AdminConfirmDialog from '../../components/admin/AdminConfirmDialog'
import AdminLayout from '../../components/admin/AdminLayout'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge'
import {
  getAdminExamDetail,
  getAdminQuestions,
  prepareAdminExamPaper,
  updateAdminExam,
  updateAdminExamPaperQuestions,
} from '../../services/api/adminService'
import { formatAdminNumber } from '../../utils/adminFormat'

export default function AdminExamDetailsPage({ initialDetail = null }) {
  const { examId } = useParams()
  const [detail, setDetail] = useState(initialDetail)
  const [isLoading, setIsLoading] = useState(!initialDetail)
  const [errorMessage, setErrorMessage] = useState('')
  const [actionMessage, setActionMessage] = useState('')
  const [confirmState, setConfirmState] = useState(null)
  const [isMutating, setIsMutating] = useState(false)

  const [editForm, setEditForm] = useState(null)
  const [availableQuestions, setAvailableQuestions] = useState([])
  const [questionSearch, setQuestionSearch] = useState('')

  const syncForm = (loaded) => {
    const ex = loaded?.exam
    if (!ex) return
    setEditForm({
      title: ex.title || '',
      title_bn: ex.title_bn || '',
      description: ex.description || '',
      question_count_override: ex.question_count_override ?? '',
      duration_seconds_override: ex.duration_seconds_override ?? '',
    })
  }

  const loadDetail = useCallback(async () => {
    if (!examId) return
    setIsLoading(true)
    setErrorMessage('')
    try {
      const res = await getAdminExamDetail(examId)
      setDetail(res)
      syncForm(res)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'পরীক্ষার বিবরণ লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [examId])

  useEffect(() => {
    if (initialDetail !== null) {
      syncForm(initialDetail)
      return
    }
    loadDetail()
  }, [initialDetail, loadDetail])

  const loadBankQuestions = useCallback(async (q) => {
    try {
      const res = await getAdminQuestions({ q: q || undefined, is_active: true, page: 1, page_size: 15 })
      setAvailableQuestions(Array.isArray(res?.items) ? res.items : [])
    } catch {
      // Ignore silent lookup failures
    }
  }, [])

  useEffect(() => {
    if (initialDetail !== null) return
    loadBankQuestions(questionSearch)
  }, [initialDetail, questionSearch, loadBankQuestions])

  const handleSaveMeta = async (event) => {
    event.preventDefault()
    if (!detail?.exam || !editForm) return
    setIsMutating(true)
    setErrorMessage('')
    setActionMessage('')
    try {
      const res = await updateAdminExam(detail.exam.id, {
        title: editForm.title,
        title_bn: editForm.title_bn,
        description: editForm.description,
        question_count_override: editForm.question_count_override
          ? Number(editForm.question_count_override)
          : null,
        duration_seconds_override: editForm.duration_seconds_override
          ? Number(editForm.duration_seconds_override)
          : null,
      })
      setDetail(res)
      syncForm(res)
      setActionMessage('পরীক্ষার তথ্য সফলভাবে সংরক্ষিত হয়েছে।')
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'তথ্য সংরক্ষণ ব্যর্থ হয়েছে।')
    } finally {
      setIsMutating(false)
    }
  }

  const handlePreparePaper = async () => {
    if (!detail?.exam) return
    setIsMutating(true)
    setErrorMessage('')
    setActionMessage('')
    try {
      const res = await prepareAdminExamPaper(detail.exam.id, {})
      setDetail(res)
      setActionMessage('প্রশ্নপত্র সফলভাবে প্রস্তুত করা হয়েছে।')
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'প্রশ্নপত্র প্রস্তুত করা যায়নি।')
    } finally {
      setIsMutating(false)
    }
  }

  const updatePaperOrder = async (nextIds) => {
    if (!detail?.exam) return
    setIsMutating(true)
    setErrorMessage('')
    try {
      const res = await updateAdminExamPaperQuestions(detail.exam.id, {
        question_ids: nextIds,
      })
      setDetail(res)
      setActionMessage('প্রশ্নপত্রের প্রশ্ন তালিকা হালনাগাদ হয়েছে।')
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'প্রশ্নপত্র আপডেট করা যায়নি।')
    } finally {
      setIsMutating(false)
    }
  }

  const handleConfirmStatus = async () => {
    if (!confirmState || !detail?.exam) return
    setIsMutating(true)
    setErrorMessage('')
    setActionMessage('')
    try {
      const res = await updateAdminExam(detail.exam.id, {
        status: confirmState.nextStatus,
      })
      setDetail(res)
      setConfirmState(null)
      setActionMessage('পরীক্ষার অবস্থা হালনাগাদ করা হয়েছে।')
    } catch (err) {
      setConfirmState(null)
      setErrorMessage(err instanceof Error ? err.message : 'অবস্থা পরিবর্তন ব্যর্থ হয়েছে।')
    } finally {
      setIsMutating(false)
    }
  }

  const exam = detail?.exam
  const paperQuestions = detail?.paper_questions || []
  const paperIds = paperQuestions.map((p) => p.question_id)

  const moveQuestion = (index, delta) => {
    const target = index + delta
    if (target < 0 || target >= paperIds.length) return
    const copy = [...paperIds]
    ;[copy[index], copy[target]] = [copy[target], copy[index]]
    updatePaperOrder(copy)
  }

  return (
    <AdminLayout>
      <div className="space-y-5">
        <Link
          to="/admin/exams"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-forest hover:underline sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>পরীক্ষার তালিকায় ফিরুন</span>
        </Link>

        {errorMessage ? (
          <div role="alert" className="rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error">
            {errorMessage}
          </div>
        ) : null}

        {actionMessage ? (
          <div className="flex items-center gap-2 rounded-2xl border border-brand-sage/45 bg-emerald-50 p-4 text-xs font-semibold text-brand-forest">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionMessage}</span>
          </div>
        ) : null}

        {isLoading ? (
          <div className="flex min-h-[200px] items-center justify-center gap-2 rounded-2xl border border-app-border bg-app-surface p-8 text-sm text-app-muted">
            <Loader2 className="h-5 w-5 animate-spin text-brand-forest" aria-hidden="true" />
            <span>লোড হচ্ছে...</span>
          </div>
        ) : exam ? (
          <>
            {/* Header & Lifecycle Controls */}
            <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-bold text-app-text">
                      {exam.title_bn || exam.title}
                    </h1>
                    <AdminStatusBadge status={exam.status} />
                  </div>
                  <p className="mt-1 text-xs text-app-muted">
                    স্লাগ: {exam.slug} • মোড: {exam.exam_mode?.name_bn} • প্রস্তুতকৃত প্রশ্ন:{' '}
                    {formatAdminNumber(detail.actual_question_count)} /{' '}
                    {formatAdminNumber(detail.target_question_count)} • মোট প্রচেষ্টা:{' '}
                    {formatAdminNumber(exam.attempts_count)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={handlePreparePaper}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-brand-forest bg-white px-3.5 py-1.5 text-xs font-semibold text-brand-forest hover:bg-brand-forest/5"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>স্বয়ংক্রিয় প্রশ্নপত্র প্রস্তুত করুন</span>
                  </button>

                  {exam.status !== 'published' ? (
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() =>
                        setConfirmState({
                          nextStatus: 'published',
                          title: 'পরীক্ষাটি প্রকাশ করবেন?',
                          message: 'প্রকাশ করার পর শিক্ষার্থীরা এই পরীক্ষাটি দেখতে ও অংশগ্রহণ করতে পারবে। প্রশ্নপত্র প্রস্তুত না থাকলে প্রকাশ করা যাবে না।',
                          variant: 'primary',
                        })
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-forest px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-forest/90"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>প্রকাশ করুন</span>
                    </button>
                  ) : null}

                  {exam.status !== 'cancelled' ? (
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() =>
                        setConfirmState({
                          nextStatus: 'cancelled',
                          title: 'পরীক্ষাটি বাতিল করবেন?',
                          message: 'পরীক্ষা বাতিল করলে নতুন শিক্ষার্থীরা অংশ নিতে পারবে না, তবে পূর্বের ফলাফল ও স্ন্যাপশট সংরক্ষিত থাকবে।',
                          variant: 'danger',
                        })
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-app-error/30 bg-red-50 px-3 py-1.5 text-xs font-semibold text-app-error"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>বাতিল</span>
                    </button>
                  ) : null}

                  {exam.status !== 'archived' ? (
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() =>
                        setConfirmState({
                          nextStatus: 'archived',
                          title: 'পরীক্ষাটি আর্কাইভ করবেন?',
                          message: 'পরীক্ষাটি আর্কাইভড হিসেবে চিহ্নিত হবে।',
                          variant: 'danger',
                        })
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-app-border bg-app-bg px-3 py-1.5 text-xs font-semibold text-app-text"
                    >
                      <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>আর্কাইভ</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </section>

            {/* Metadata Form */}
            {editForm ? (
              <form
                onSubmit={handleSaveMeta}
                className="space-y-4 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs"
              >
                <h2 className="text-base font-bold text-app-text">পরীক্ষার তথ্য সম্পাদনা</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-semibold text-app-text">
                    <span>ইংরেজি শিরোনাম</span>
                    <input
                      required
                      value={editForm.title}
                      onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                      className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-app-text">
                    <span>বাংলা শিরোনাম</span>
                    <input
                      required
                      value={editForm.title_bn}
                      onChange={(e) => setEditForm((p) => ({ ...p, title_bn: e.target.value }))}
                      className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-app-text">
                    <span>প্রশ্ন সংখ্যা ওভাররাইড</span>
                    <input
                      type="number"
                      min={1}
                      value={editForm.question_count_override}
                      onChange={(e) =>
                        setEditForm((p) => ({
                          ...p,
                          question_count_override: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-app-text">
                    <span>সময়সীমা (সেকেন্ড)</span>
                    <input
                      type="number"
                      min={60}
                      value={editForm.duration_seconds_override}
                      onChange={(e) =>
                        setEditForm((p) => ({
                          ...p,
                          duration_seconds_override: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                    />
                  </label>
                </div>
                <label className="block space-y-1 text-xs font-semibold text-app-text">
                  <span>বিবরণ</span>
                  <textarea
                    rows={2}
                    value={editForm.description}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, description: e.target.value }))
                    }
                    className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                  />
                </label>
                <button
                  type="submit"
                  disabled={isMutating}
                  className="rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  তথ্য সংরক্ষণ করুন
                </button>
              </form>
            ) : null}

            {/* Paper Readiness & Question List + Add Panel */}
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div className="space-y-3 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs lg:col-span-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-app-text">
                    প্রস্তুত প্রশ্নপত্র ({formatAdminNumber(paperQuestions.length)}টি প্রশ্ন)
                  </h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      detail.paper_ready
                        ? 'bg-emerald-50 text-brand-forest'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {detail.paper_ready ? 'প্রশ্নপত্র প্রস্তুত' : 'প্রশ্নপত্র প্রস্তুত নয়'}
                  </span>
                </div>

                {paperQuestions.length === 0 ? (
                  <p className="py-6 text-center text-xs text-app-muted">
                    এখনো কোনো প্রশ্ন যুক্ত হয়নি। উপরের বাটন দিয়ে স্বয়ংক্রিয় প্রশ্নপত্র তৈরি করুন অথবা ডান পাশ থেকে প্রশ্ন যুক্ত করুন।
                  </p>
                ) : (
                  <ul className="divide-y divide-app-border">
                    {paperQuestions.map((row, idx) => (
                      <li
                        key={row.exam_question_id}
                        className="flex items-start justify-between gap-3 py-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-app-text">
                            {formatAdminNumber(row.position)}. {row.question_text}
                          </p>
                          <p className="mt-0.5 text-app-muted">
                            {row.subject_name} • উত্তর: {row.correct_option}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={isMutating || idx === 0}
                            onClick={() => moveQuestion(idx, -1)}
                            aria-label="উপরে নিন"
                            className="rounded-lg border border-app-border p-1 text-app-text disabled:opacity-40"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={isMutating || idx === paperQuestions.length - 1}
                            onClick={() => moveQuestion(idx, 1)}
                            aria-label="নিচে নিন"
                            className="rounded-lg border border-app-border p-1 text-app-text disabled:opacity-40"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() =>
                              updatePaperOrder(
                                paperIds.filter((qid) => qid !== row.question_id)
                              )
                            }
                            aria-label="প্রশ্নপত্র থেকে সরান"
                            className="rounded-lg border border-app-error/30 bg-red-50 p-1 text-app-error"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Add Question from Bank */}
              <div className="space-y-3 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
                <h2 className="text-sm font-bold text-app-text">প্রশ্নব্যাংক থেকে যুক্ত করুন</h2>
                <input
                  type="search"
                  value={questionSearch}
                  onChange={(e) => setQuestionSearch(e.target.value)}
                  placeholder="প্রশ্ন খুঁজুন..."
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-xs"
                />
                <ul className="max-h-96 divide-y divide-app-border overflow-y-auto text-xs">
                  {availableQuestions.map((q) => {
                    const alreadyAdded = paperIds.includes(q.id)
                    return (
                      <li key={q.id} className="flex items-start justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <p className="line-clamp-2 font-medium text-app-text">
                            {q.question_text}
                          </p>
                          <span className="text-[11px] text-app-muted">
                            {q.subject_name_bn || q.subject_name}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={alreadyAdded || isMutating}
                          onClick={() => updatePaperOrder([...paperIds, q.id])}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand-forest px-2 py-1 text-[11px] font-semibold text-white disabled:bg-app-bg disabled:text-app-muted"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          <span>{alreadyAdded ? 'যুক্ত' : 'যোগ'}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </section>
          </>
        ) : null}

        <AdminConfirmDialog
          isOpen={Boolean(confirmState)}
          title={confirmState?.title || ''}
          message={confirmState?.message || ''}
          variant={confirmState?.variant || 'primary'}
          isSubmitting={isMutating}
          onConfirm={handleConfirmStatus}
          onCancel={() => setConfirmState(null)}
        />
      </div>
    </AdminLayout>
  )
}
