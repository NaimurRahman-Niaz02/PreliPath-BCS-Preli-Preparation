import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  CalendarCheck2,
  Crown,
  Loader2,
  Plus,
  RefreshCw,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import StudyPlanHistory from '../components/ai/study-plan/StudyPlanHistory'
import StudyPlanOverview from '../components/ai/study-plan/StudyPlanOverview'
import StudyPlanProgress from '../components/ai/study-plan/StudyPlanProgress'
import StudyPlanSetupForm from '../components/ai/study-plan/StudyPlanSetupForm'
import StudyPlanWeek from '../components/ai/study-plan/StudyPlanWeek'
import AppShell from '../components/layout/AppShell'
import {
  generateStudyPlan,
  getCurrentStudyPlan,
  getStudyPlanById,
  getStudyPlanHistory,
  updateStudyPlanTaskStatus,
} from '../services/api/aiService'
import { getPracticeSubjects } from '../services/api/practiceService'
import { mapAIExplanationError } from '../utils/aiErrorFormat'

export default function AIStudyPlanPage({
  initialPlanResponse = null,
  initialHistory = null,
  initialErrorState = null,
  initialSubjects = null,
}) {
  const [planResponse, setPlanResponse] = useState(initialPlanResponse)
  const [historyItems, setHistoryItems] = useState(initialHistory?.items || [])
  const [subjects, setSubjects] = useState(initialSubjects || [])
  const [isLoading, setIsLoading] = useState(!initialPlanResponse && !initialErrorState)
  const [isLoadingHistory, setIsLoadingHistory] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [updatingTaskId, setUpdatingTaskId] = useState(null)
  const [showSetupForm, setShowSetupForm] = useState(false)
  const [errorState, setErrorState] = useState(initialErrorState)
  const [actionError, setActionError] = useState(null)
  const inFlightRef = useRef(false)

  const refreshAll = useCallback(async () => {
    setIsLoading(true)
    setErrorState(null)
    setActionError(null)
    try {
      const [currentData, historyData, subjectsData] = await Promise.all([
        getCurrentStudyPlan(),
        getStudyPlanHistory().catch(() => ({ items: [], total: 0 })),
        getPracticeSubjects().catch(() => []),
      ])
      setPlanResponse(currentData)
      setHistoryItems(Array.isArray(historyData?.items) ? historyData.items : [])
      const subjectList = Array.isArray(subjectsData)
        ? subjectsData
        : Array.isArray(subjectsData?.items)
          ? subjectsData.items
          : Array.isArray(subjectsData?.subjects)
            ? subjectsData.subjects
            : []
      setSubjects(subjectList)
      if (!currentData?.plan) {
        setShowSetupForm(true)
      }
    } catch (error) {
      setPlanResponse(null)
      setErrorState(mapAIExplanationError(error))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (initialPlanResponse !== null || initialErrorState !== null) {
      return
    }
    refreshAll()
  }, [initialPlanResponse, initialErrorState, refreshAll])

  const loadHistory = useCallback(async () => {
    setIsLoadingHistory(true)
    try {
      const historyData = await getStudyPlanHistory()
      setHistoryItems(Array.isArray(historyData?.items) ? historyData.items : [])
    } catch {
      // Keep existing history if background reload fails.
    } finally {
      setIsLoadingHistory(false)
    }
  }, [])

  const handleGeneratePlan = useCallback(
    async (formPayload) => {
      if (inFlightRef.current) return
      inFlightRef.current = true
      setIsGenerating(true)
      setActionError(null)
      try {
        const result = await generateStudyPlan(formPayload)
        setPlanResponse(result)
        setShowSetupForm(false)
        loadHistory()
      } catch (error) {
        const mapped = mapAIExplanationError(error)
        if (mapped.status === 'entitlement_denied') {
          setErrorState(mapped)
        } else {
          setActionError(mapped)
        }
      } finally {
        inFlightRef.current = false
        setIsGenerating(false)
      }
    },
    [loadHistory]
  )

  const handleSelectHistoryPlan = useCallback(async (planId) => {
    setActionError(null)
    try {
      const selected = await getStudyPlanById(planId)
      setPlanResponse(selected)
      setShowSetupForm(false)
    } catch (error) {
      setActionError(mapAIExplanationError(error))
    }
  }, [])

  const handleUpdateTaskStatus = useCallback(
    async (taskId, newStatus) => {
      const activePlanId = planResponse?.plan?.id
      if (!activePlanId || updatingTaskId) return
      setUpdatingTaskId(taskId)
      setActionError(null)
      try {
        const updated = await updateStudyPlanTaskStatus(activePlanId, taskId, newStatus)
        setPlanResponse(updated)
        if (updated?.plan) {
          setHistoryItems((prev) =>
            prev.map((item) =>
              item.id === updated.plan.id
                ? {
                    ...item,
                    status: updated.plan.status,
                    progress: updated.plan.progress,
                  }
                : item
            )
          )
        }
      } catch (error) {
        setActionError(mapAIExplanationError(error))
      } finally {
        setUpdatingTaskId(null)
      }
    },
    [planResponse?.plan?.id, updatingTaskId]
  )

  const currentPlan = planResponse?.plan || null
  const isArchivedPlan = currentPlan?.status === 'archived'

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Top Hero & Controls */}
        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-forest/10 text-brand-forest">
                <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-app-text sm:text-2xl">
                  তোমার এআই স্টাডি প্ল্যান
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-app-text-secondary sm:text-sm">
                  তোমার পড়ার সময়, দুর্বল বিষয় ও ভুলের খাতার ভিত্তিতে তৈরি কাস্টম বিসিএস প্রিলিমিনারি রুটিন।
                </p>
              </div>
            </div>

            {currentPlan && errorState?.status !== 'entitlement_denied' ? (
              <div className="flex flex-wrap items-center gap-2">
                {isArchivedPlan ? (
                  <button
                    type="button"
                    onClick={refreshAll}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-brand-forest bg-white px-3.5 py-2 text-xs font-semibold text-brand-forest hover:bg-brand-forest/5 sm:text-sm"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>বর্তমান প্ল্যানে ফিরুন</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => setShowSetupForm((prev) => !prev)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-maroon/90 sm:text-sm"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{showSetupForm ? 'ফর্ম লুকান' : 'নতুন প্ল্যান তৈরি করুন'}</span>
                </button>
              </div>
            ) : null}
          </div>
        </section>

        {/* Initial loading */}
        {isLoading ? (
          <section className="flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-app-border bg-app-surface p-8 text-center">
            <Loader2
              className="h-7 w-7 animate-spin text-brand-forest"
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-medium text-app-text-secondary">
              তোমার স্টাডি প্ল্যান লোড হচ্ছে...
            </p>
          </section>
        ) : errorState?.status === 'entitlement_denied' ? (
          <section className="rounded-2xl border border-brand-maroon/30 bg-brand-cream/40 p-6 shadow-xs sm:p-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-maroon px-3 py-1 text-xs font-bold text-white">
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>প্রো সাবস্ক্রিপশন প্রয়োজন</span>
            </span>
            <h2 className="mt-3 text-lg font-bold text-app-text sm:text-xl">
              ব্যক্তিগতকৃত AI স্টাডি প্ল্যান প্রো সুবিধার অন্তর্ভুক্ত
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-app-text-secondary">
              {errorState.message ||
                'আপনার দুর্বলতা ও পরীক্ষার তথ্যের ওপর ভিত্তি করে ৭, ১৪ বা ৩০ দিনের AI স্টাডি প্ল্যান তৈরি করতে প্রো সাবস্ক্রিপশন নিন।'}
            </p>
            <div className="mt-4">
              <Link
                to="/plans"
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-brand-maroon px-5 py-2 text-sm font-semibold text-white hover:bg-brand-maroon/90"
              >
                সাবস্ক্রিপশন প্ল্যান দেখুন
              </Link>
            </div>
          </section>
        ) : errorState ? (
          <section
            role="alert"
            className="rounded-2xl border border-app-error/30 bg-red-50 p-5 text-app-error"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="space-y-2">
                <p className="text-sm font-semibold">{errorState.message}</p>
                <button
                  type="button"
                  onClick={refreshAll}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-app-error/30 bg-white px-3 py-1.5 text-xs font-semibold text-app-error hover:bg-red-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>আবার চেষ্টা করুন</span>
                </button>
              </div>
            </div>
          </section>
        ) : (
          <>
            {actionError ? (
              <section
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error sm:text-sm"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionError.message}</span>
              </section>
            ) : null}

            {(showSetupForm || !currentPlan) ? (
              <StudyPlanSetupForm
                subjects={subjects}
                hasExistingActivePlan={Boolean(currentPlan && currentPlan.status === 'active')}
                isGenerating={isGenerating}
                onSubmit={handleGeneratePlan}
                onCancel={currentPlan ? () => setShowSetupForm(false) : null}
              />
            ) : null}

            {currentPlan ? (
              <div className="space-y-5">
                {isArchivedPlan ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-app-border bg-app-surface px-4 py-3 text-xs font-medium text-app-text-secondary sm:text-sm">
                    <span className="inline-flex items-center gap-1.5">
                      <Archive className="h-4 w-4 text-app-muted" aria-hidden="true" />
                      <span>এটি একটি পূর্ববর্তী সংরক্ষিত প্ল্যান (শুধু দেখার জন্য)।</span>
                    </span>
                    <button
                      type="button"
                      onClick={refreshAll}
                      className="text-xs font-bold text-brand-forest hover:underline"
                    >
                      সক্রিয় প্ল্যানে ফিরুন
                    </button>
                  </div>
                ) : null}

                <StudyPlanOverview plan={currentPlan} />
                <StudyPlanProgress progress={currentPlan.progress} />
                <StudyPlanWeek
                  tasks={currentPlan.tasks}
                  isReadOnly={isArchivedPlan}
                  updatingTaskId={updatingTaskId}
                  onUpdateTaskStatus={handleUpdateTaskStatus}
                />
              </div>
            ) : null}

            <StudyPlanHistory
              historyItems={historyItems}
              activeViewedPlanId={currentPlan?.id || null}
              isLoading={isLoadingHistory}
              onSelectPlan={handleSelectHistoryPlan}
            />
          </>
        )}
      </div>
    </AppShell>
  )
}
