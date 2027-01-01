import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  BookmarkX,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  HelpCircle,
  Loader2,
  Minus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import AppShell from '../components/layout/AppShell'
import {
  generateWeaknessAnalysis,
  getLatestWeaknessAnalysis,
} from '../services/api/aiService'
import { AI_MESSAGES, mapAIExplanationError } from '../utils/aiErrorFormat'
import { toBanglaDigits } from '../utils/practiceFormat'
import {
  ANALYSIS_PERIOD_OPTIONS,
  CLASSIFICATION_META,
  PATTERN_TYPE_LABELS,
  PRIORITY_META,
  TREND_META,
  buildMistakeVaultFilterUrl,
  buildPracticeSubjectUrl,
  formatAnalysisDateBn,
  formatDeltaPointsBn,
  formatPercentBn,
} from '../utils/weaknessAnalysisFormat'

function TrendBadge({ trendStatus, deltaPp }) {
  const meta = TREND_META[trendStatus] || TREND_META.insufficient_history
  const deltaLabel = formatDeltaPointsBn(deltaPp)
  let Icon = Minus
  if (trendStatus === 'improving') Icon = ArrowUpRight
  else if (trendStatus === 'declining') Icon = ArrowDownRight
  else if (trendStatus === 'insufficient_history') Icon = HelpCircle

  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${meta.badgeClass}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{meta.label}</span>
      {deltaLabel ? <span>({deltaLabel})</span> : null}
    </span>
  )
}

function ClassificationBadge({ classification }) {
  const meta =
    CLASSIFICATION_META[classification] || CLASSIFICATION_META.insufficient_data
  let Icon = HelpCircle
  if (classification === 'strong') Icon = CheckCircle2
  else if (classification === 'weak') Icon = AlertTriangle
  else if (classification === 'moderate') Icon = BarChart3

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  )
}

export default function AIAnalysisPage({
  initialReport = null,
  initialErrorState = null,
}) {
  const [period, setPeriod] = useState('last_30_days')
  const [report, setReport] = useState(initialReport)
  const [isLoadingInitial, setIsLoadingInitial] = useState(
    !initialReport && !initialErrorState
  )
  const [isGenerating, setIsGenerating] = useState(false)
  const [errorState, setErrorState] = useState(initialErrorState)
  const inFlightRef = useRef(false)

  const loadLatestForPeriod = useCallback(async (targetPeriod) => {
    setIsLoadingInitial(true)
    setErrorState(null)
    try {
      const data = await getLatestWeaknessAnalysis(targetPeriod)
      setReport(data)
    } catch (error) {
      setReport(null)
      setErrorState(mapAIExplanationError(error))
    } finally {
      setIsLoadingInitial(false)
    }
  }, [])

  useEffect(() => {
    loadLatestForPeriod(period)
  }, [loadLatestForPeriod, period])

  const handleGenerateAnalysis = async ({ forceRefresh = false } = {}) => {
    if (inFlightRef.current) return
    inFlightRef.current = true
    setIsGenerating(true)
    setErrorState(null)
    try {
      const data = await generateWeaknessAnalysis({
        period,
        language: 'bn',
        force_refresh: forceRefresh,
      })
      setReport(data)
    } catch (error) {
      setErrorState(mapAIExplanationError(error))
    } finally {
      inFlightRef.current = false
      setIsGenerating(false)
    }
  }

  const stats = report?.statistics || null
  const analysis = report?.analysis || null
  const vault = stats?.mistake_vault_summary || null

  const subjectLookup = useMemo(() => {
    const map = new Map()
    ;(stats?.subjects || []).forEach((s) => map.set(s.subject_id, s))
    return map
  }, [stats])

  const topicLookup = useMemo(() => {
    const map = new Map()
    ;(stats?.topics || []).forEach((t) => map.set(t.topic_id, t))
    return map
  }, [stats])

  const aiSubjectMap = useMemo(() => {
    const map = new Map()
    ;(analysis?.subject_analyses || []).forEach((s) => map.set(s.subject_id, s))
    return map
  }, [analysis])

  const aiTopicMap = useMemo(() => {
    const map = new Map()
    ;(analysis?.subject_analyses || []).forEach((subj) => {
      ;(subj.weak_topics || []).forEach((wt) => {
        map.set(wt.topic_id, wt)
      })
    })
    return map
  }, [analysis])

  const hasSavedAnalysis = Boolean(analysis)
  const hasExamData = Boolean(stats && stats.total_exams > 0 && stats.total_questions > 0)

  return (
    <AppShell>
      <div className="space-y-6">
        {/* A. Page Heading */}
        <header className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h1 className="text-xl font-bold text-app-text sm:text-2xl">
                তোমার প্রস্তুতির বিশ্লেষণ
              </h1>
              <p className="mt-1 text-sm text-app-text-secondary">
                তোমার পরীক্ষার ফলাফল ও ভুলের খাতা বিশ্লেষণ করে দুর্বল বিষয়গুলো চিহ্নিত করো।
              </p>
            </div>

            {/* B. Reporting-period selector */}
            <div
              role="group"
              aria-label="বিশ্লেষণের সময়সীমা"
              className="flex flex-wrap gap-1.5 rounded-xl border border-app-border bg-app-bg p-1"
            >
              {ANALYSIS_PERIOD_OPTIONS.map((option) => {
                const active = period === option.key
                return (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={active}
                    disabled={isGenerating}
                    onClick={() => setPeriod(option.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                      active
                        ? 'bg-brand-forest text-white'
                        : 'text-app-text hover:bg-app-surface'
                    }`}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* H. Report generation controls */}
          {!errorState || errorState.status === 'error' || errorState.status === 'limit_reached' ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-app-border pt-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-app-text-secondary">
                {report?.generated_at ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-app-bg px-2.5 py-1">
                    <Clock className="h-3.5 w-3.5 text-brand-forest" aria-hidden="true" />
                    <span>সর্বশেষ বিশ্লেষণ: {formatAnalysisDateBn(report.generated_at)}</span>
                  </span>
                ) : null}

                {report?.cached && !report?.is_stale ? (
                  <span className="rounded-lg border border-brand-sage/35 bg-brand-cream/55 px-2.5 py-1 font-semibold text-brand-forest">
                    সংরক্ষিত বিশ্লেষণ (ক্যাশ)
                  </span>
                ) : null}

                {report?.is_stale ? (
                  <span className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-semibold text-amber-900">
                    নতুন পরীক্ষা বা অনুশীলনের তথ্য পাওয়া গেছে — হালনাগাদ করুন
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hasExamData ? (
                  <button
                    type="button"
                    disabled={isGenerating || isLoadingInitial}
                    onClick={() =>
                      handleGenerateAnalysis({
                        forceRefresh: hasSavedAnalysis && !report?.is_stale,
                      })
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-maroon/90 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
                  >
                    {isGenerating ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : hasSavedAnalysis ? (
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>
                      {isGenerating
                        ? 'AI বিশ্লেষণ তৈরি হচ্ছে...'
                        : hasSavedAnalysis
                          ? 'বিশ্লেষণ হালনাগাদ করুন'
                          : 'AI বিশ্লেষণ তৈরি করুন'}
                    </span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </header>

        {/* Entitlement / Limit / Provider Errors */}
        {errorState?.status === 'entitlement_denied' ? (
          <div
            role="status"
            className="rounded-2xl border border-brand-maroon/30 bg-brand-cream/55 p-6 text-center sm:p-8"
          >
            <ShieldAlert
              className="mx-auto h-8 w-8 text-brand-maroon"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-lg font-bold text-brand-maroon">
              সাবস্ক্রিপশন আপগ্রেড প্রয়োজন
            </h2>
            <p className="mx-auto mt-1.5 max-w-xl text-sm text-app-text">
              {errorState.message || AI_MESSAGES.proAccess}
            </p>
            <Link
              to="/plans"
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand-maroon px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-maroon/90"
            >
              <span>সাবস্ক্রিপশন প্ল্যান দেখুন</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : errorState?.status === 'limit_reached' ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
          >
            <span className="font-medium">{errorState.message || AI_MESSAGES.limit}</span>
            <Link
              to="/plans"
              className="rounded-xl border border-amber-400 bg-white px-3.5 py-1.5 text-xs font-semibold text-amber-900"
            >
              প্ল্যান দেখুন
            </Link>
          </div>
        ) : errorState?.status === 'error' ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-app-error/30 bg-red-50 p-4 text-sm text-app-error"
          >
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
              <span>{errorState.message}</span>
            </div>
            <button
              type="button"
              onClick={() =>
                report ? handleGenerateAnalysis({ forceRefresh: false }) : loadLatestForPeriod(period)
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-app-error/30 bg-white px-3.5 py-1.5 text-xs font-semibold text-app-error"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>আবার চেষ্টা করুন</span>
            </button>
          </div>
        ) : null}

        {/* Loading Skeleton */}
        {isLoadingInitial ? (
          <div className="space-y-4" aria-label="বিশ্লেষণ লোড হচ্ছে">
            <div className="h-32 animate-pulse rounded-2xl border border-app-border bg-app-surface" />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="h-44 animate-pulse rounded-2xl border border-app-border bg-app-surface" />
              <div className="h-44 animate-pulse rounded-2xl border border-app-border bg-app-surface" />
            </div>
          </div>
        ) : stats && !hasExamData ? (
          /* Empty / Insufficient Exam Data State */
          <section
            aria-label="পর্যাপ্ত পরীক্ষার তথ্য নেই"
            className="rounded-2xl border border-app-border bg-app-surface p-6 text-center sm:p-8"
          >
            <ClipboardCheck
              className="mx-auto h-9 w-9 text-brand-forest"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-lg font-bold text-app-text">
              পর্যাপ্ত পরীক্ষার তথ্য পাওয়া যায়নি
            </h2>
            <p className="mx-auto mt-1.5 max-w-lg text-sm text-app-text-secondary">
              {report?.message ||
                'এই সময়সীমায় আপনার কোনো সম্পন্ন পরীক্ষা পাওয়া যায়নি। দুর্বলতার বিশ্লেষণ পেতে প্রথমে একটি পরীক্ষা সম্পন্ন করুন।'}
            </p>
            <Link
              to="/exams"
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-forest/90"
            >
              <span>পরীক্ষা দিন</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </section>
        ) : stats ? (
          <>
            {/* C. Overall Performance Summary */}
            <section
              aria-label="সামগ্রিক পরীক্ষার পরিসংখ্যান"
              className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-app-text sm:text-lg">
                  সামগ্রিক পরীক্ষার ফলাফল (পোস্টগ্রেএসকিউএল তথ্য)
                </h2>
                <TrendBadge
                  trendStatus={stats.trend_status}
                  deltaPp={stats.accuracy_delta_pp}
                />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                <div className="rounded-xl border border-app-border bg-app-bg p-3">
                  <p className="text-xs text-app-muted">সম্পন্ন পরীক্ষা</p>
                  <p className="mt-1 text-lg font-bold text-app-text">
                    {toBanglaDigits(stats.total_exams)}টি
                  </p>
                </div>
                <div className="rounded-xl border border-app-border bg-app-bg p-3">
                  <p className="text-xs text-app-muted">মোট প্রশ্ন</p>
                  <p className="mt-1 text-lg font-bold text-app-text">
                    {toBanglaDigits(stats.total_questions)}টি
                  </p>
                </div>
                <div className="rounded-xl border border-app-border bg-app-bg p-3">
                  <p className="text-xs text-app-muted">সঠিক উত্তর</p>
                  <p className="mt-1 text-lg font-bold text-brand-forest">
                    {toBanglaDigits(stats.correct)}টি
                  </p>
                </div>
                <div className="rounded-xl border border-app-border bg-app-bg p-3">
                  <p className="text-xs text-app-muted">ভুল উত্তর</p>
                  <p className="mt-1 text-lg font-bold text-app-error">
                    {toBanglaDigits(stats.incorrect)}টি
                  </p>
                </div>
                <div className="rounded-xl border border-app-border bg-app-bg p-3">
                  <p className="text-xs text-app-muted">বাদ পড়া</p>
                  <p className="mt-1 text-lg font-bold text-app-text">
                    {toBanglaDigits(stats.unanswered)}টি
                  </p>
                </div>
                <div className="rounded-xl border border-brand-forest/25 bg-brand-forest/5 p-3">
                  <p className="text-xs text-brand-forest">সঠিকতার হার (Accuracy)</p>
                  <p className="mt-1 text-lg font-bold text-brand-forest">
                    {formatPercentBn(stats.accuracy)}
                  </p>
                </div>
                <div className="rounded-xl border border-brand-maroon/25 bg-brand-cream/45 p-3">
                  <p className="text-xs text-brand-maroon">উত্তর প্রদানের হার (Coverage)</p>
                  <p className="mt-1 text-lg font-bold text-brand-maroon">
                    {formatPercentBn(stats.coverage)}
                  </p>
                </div>
              </div>

              <p className="mt-3 text-xs text-app-muted">
                দ্রষ্টব্য: সঠিকতার হার (Accuracy) কেবল উত্তর দেওয়া প্রশ্নগুলোর (সঠিক + ভুল) ওপর নির্ণয় করা হয়েছে; উত্তর প্রদানের হার (Coverage) মোট প্রশ্নের কত শতাংশে উত্তর দেওয়া হয়েছে তা দেখায়। অনুশীলন (Anushilon) ইতিহাস সংরক্ষিত না থাকায় তা এই বিশ্লেষণে অন্তর্ভুক্ত নয়।
              </p>
            </section>

            {/* AI Summary Box or Prompt to Generate */}
            {analysis ? (
              <section
                aria-label="AI সারসংক্ষেপ"
                className="rounded-2xl border border-brand-maroon/25 bg-brand-cream/35 p-5 shadow-xs sm:p-6"
              >
                <div className="flex items-center gap-2 text-brand-maroon">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                  <h2 className="text-base font-bold sm:text-lg">PreliPath AI সারসংক্ষেপ</h2>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-app-text">
                  {analysis.summary}
                </p>
              </section>
            ) : (
              <section className="rounded-2xl border border-dashed border-brand-maroon/35 bg-app-surface p-5 text-center sm:p-6">
                <p className="text-sm font-medium text-app-text">
                  এই সময়সীমার পরিসংখ্যান প্রস্তুত রয়েছে। ব্যক্তিগতকৃত AI ব্যাখ্যা ও করণীয় পেতে{' '}
                  <strong>AI বিশ্লেষণ তৈরি করুন</strong> বাটনে ক্লিক করুন।
                </p>
              </section>
            )}

            {/* D. Subject Analysis */}
            <section aria-label="বিষয়ভিত্তিক বিশ্লেষণ" className="space-y-3">
              <h2 className="text-lg font-bold text-app-text">বিষয়ভিত্তিক বিশ্লেষণ</h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {stats.subjects.map((subj) => {
                  const aiSubj = aiSubjectMap.get(subj.subject_id)
                  const finalClass = subj.sample_sufficient
                    ? aiSubj?.classification || subj.classification
                    : 'insufficient_data'
                  return (
                    <article
                      key={subj.subject_id}
                      className="flex flex-col justify-between rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs"
                    >
                      <div>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-bold text-app-text">
                              {subj.subject_name}
                            </h3>
                            <p className="mt-0.5 text-xs text-app-muted">
                              উত্তর দেওয়া: {toBanglaDigits(subj.answered_questions)} /{' '}
                              {toBanglaDigits(subj.total_questions)}টি প্রশ্ন
                            </p>
                          </div>
                          <ClassificationBadge classification={finalClass} />
                        </div>

                        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-app-bg p-2.5 text-xs">
                          <div>
                            <span className="block text-app-muted">সঠিকতার হার</span>
                            <strong className="text-sm text-brand-forest">
                              {formatPercentBn(subj.accuracy)}
                            </strong>
                          </div>
                          <div>
                            <span className="block text-app-muted">উত্তর প্রদান</span>
                            <strong className="text-sm text-app-text">
                              {formatPercentBn(subj.coverage)}
                            </strong>
                          </div>
                          <div>
                            <span className="block text-app-muted">প্রবণতা</span>
                            <TrendBadge
                              trendStatus={subj.trend_status}
                              deltaPp={subj.accuracy_delta_pp}
                            />
                          </div>
                        </div>

                        {aiSubj?.explanation ? (
                          <p className="mt-3 text-xs leading-relaxed text-app-text sm:text-sm">
                            {aiSubj.explanation}
                          </p>
                        ) : null}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-app-border/70 pt-3">
                        <Link
                          to={buildPracticeSubjectUrl(subj.subject_slug)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-forest hover:underline"
                        >
                          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>অনুশীলনে পড়ুন</span>
                        </Link>
                        {subj.active_mistakes > 0 ? (
                          <Link
                            to={buildMistakeVaultFilterUrl({
                              subjectId: subj.subject_id,
                            })}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-maroon hover:underline"
                          >
                            <span>ভুলের খাতা ({toBanglaDigits(subj.active_mistakes)}টি সক্রিয়)</span>
                          </Link>
                        ) : null}
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>

            {/* E. Topic Analysis */}
            <section aria-label="টপিকভিত্তিক বিশ্লেষণ" className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold text-app-text">টপিকভিত্তিক বিশ্লেষণ</h2>
                <span className="text-xs text-app-muted">
                  নূন্যতম {toBanglaDigits(stats.min_sample_size)}টি উত্তর দেওয়া প্রশ্ন না থাকলে পর্যাপ্ত তথ্য নেই হিসেবে চিহ্নিত হয়
                </span>
              </div>

              <div className="space-y-3">
                {stats.topics.map((topic) => {
                  const aiTopic = aiTopicMap.get(topic.topic_id)
                  const displayClass = topic.sample_sufficient
                    ? topic.classification
                    : 'insufficient_data'
                  return (
                    <article
                      key={topic.topic_id}
                      className="rounded-2xl border border-app-border bg-app-surface p-4 shadow-xs sm:p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-brand-maroon">
                            {topic.subject_name}
                          </p>
                          <h3 className="text-base font-bold text-app-text">
                            {topic.topic_name}
                          </h3>
                        </div>
                        <ClassificationBadge classification={displayClass} />
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-app-text-secondary">
                        <span>
                          সঠিকতা: <strong className="text-app-text">{formatPercentBn(topic.accuracy)}</strong>
                        </span>
                        <span>
                          উত্তর দেওয়া:{' '}
                          <strong className="text-app-text">
                            {toBanglaDigits(topic.answered_questions)} /{' '}
                            {toBanglaDigits(topic.total_questions)}টি
                          </strong>
                        </span>
                        <span>
                          পুনরাবৃত্ত ভুল: <strong className="text-app-text">{toBanglaDigits(topic.recurring_mistakes)}টি</strong>
                        </span>
                        <TrendBadge
                          trendStatus={topic.trend_status}
                          deltaPp={topic.accuracy_delta_pp}
                        />
                      </div>

                      {aiTopic ? (
                        <div className="mt-3 rounded-xl bg-app-bg p-3 text-xs leading-relaxed text-app-text sm:text-sm">
                          <p>{aiTopic.explanation}</p>
                          <p className="mt-1 font-semibold text-brand-forest">
                            পরামর্শ: {aiTopic.recommendation}
                          </p>
                        </div>
                      ) : !topic.sample_sufficient ? (
                        <p className="mt-2 text-xs text-app-muted">
                          এই টপিকে এখনো পর্যাপ্ত সংখ্যক প্রশ্ন সমাধান হয়নি।
                        </p>
                      ) : null}
                    </article>
                  )
                })}
              </div>
            </section>

            {/* F. Recurring Mistake Patterns */}
            <section
              aria-label="পুনরাবৃত্ত ভুলের ধরণ"
              className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookmarkX className="h-5 w-5 text-brand-maroon" aria-hidden="true" />
                  <h2 className="text-base font-bold text-app-text sm:text-lg">
                    ভুলের খাতার পুনরাবৃত্তি ও সংশোধন ধারা
                  </h2>
                </div>
                <Link
                  to="/mistake-vault"
                  className="text-xs font-semibold text-brand-forest hover:underline"
                >
                  ভুলের খাতা দেখুন
                </Link>
              </div>

              {vault ? (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <div className="rounded-xl border border-app-border bg-app-bg p-3">
                    <p className="text-xs text-app-muted">সক্রিয় ভুল</p>
                    <p className="mt-1 text-base font-bold text-brand-maroon">
                      {toBanglaDigits(vault.active_items)}টি
                    </p>
                  </div>
                  <div className="rounded-xl border border-app-border bg-app-bg p-3">
                    <p className="text-xs text-app-muted">আয়ত্তে এসেছে</p>
                    <p className="mt-1 text-base font-bold text-brand-forest">
                      {toBanglaDigits(vault.mastered_items)}টি
                    </p>
                  </div>
                  <div className="rounded-xl border border-app-border bg-app-bg p-3">
                    <p className="text-xs text-app-muted">ভুল পুনরাবৃত্তি</p>
                    <p className="mt-1 text-base font-bold text-app-error">
                      {toBanglaDigits(vault.cumulative_wrong_count)} বার
                    </p>
                  </div>
                  <div className="rounded-xl border border-app-border bg-app-bg p-3">
                    <p className="text-xs text-app-muted">বাদ পড়া</p>
                    <p className="mt-1 text-base font-bold text-app-text">
                      {toBanglaDigits(vault.cumulative_skipped_count)} বার
                    </p>
                  </div>
                  <div className="rounded-xl border border-app-border bg-app-bg p-3">
                    <p className="text-xs text-app-muted">সময়সীমায় পুনঃচেষ্টা</p>
                    <p className="mt-1 text-base font-bold text-app-text">
                      {toBanglaDigits(vault.reviews_in_period)} বার
                    </p>
                  </div>
                </div>
              ) : null}

              {analysis?.recurring_patterns?.length ? (
                <div className="mt-4 space-y-2.5">
                  <p className="text-xs font-semibold text-app-muted">
                    AI শনাক্তকৃত প্যাটার্ন ও পরামর্শ
                  </p>
                  {analysis.recurring_patterns.map((pattern, idx) => (
                    <div
                      key={`${pattern.pattern_type}-${idx}`}
                      className="rounded-xl border border-app-border bg-app-bg/75 p-3.5 text-xs sm:text-sm"
                    >
                      <span className="inline-block rounded-md bg-brand-cream px-2 py-0.5 text-xs font-bold text-brand-maroon">
                        {PATTERN_TYPE_LABELS[pattern.pattern_type] || pattern.pattern_type}
                      </span>
                      <p className="mt-1.5 text-app-text">{pattern.explanation}</p>
                      <p className="mt-1 font-semibold text-brand-forest">
                        করণীয়: {pattern.recommendation}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>

            {/* G. AI Recommendations */}
            {analysis?.recommendations?.length ? (
              <section
                aria-label="ব্যক্তিগতকৃত করণীয় পরামর্শ"
                className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
              >
                <div className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-brand-forest" aria-hidden="true" />
                  <h2 className="text-base font-bold text-app-text sm:text-lg">
                    অগ্রাধিকারভিত্তিক করণীয় পরামর্শ
                  </h2>
                </div>

                <div className="mt-4 space-y-3">
                  {analysis.recommendations.map((rec, idx) => {
                    const pMeta = PRIORITY_META[rec.priority] || PRIORITY_META.medium
                    const subj = subjectLookup.get(rec.subject_id)
                    const topic = rec.topic_id ? topicLookup.get(rec.topic_id) : null
                    return (
                      <article
                        key={`${rec.subject_id}-${rec.topic_id || 'all'}-${idx}`}
                        className="rounded-xl border border-app-border bg-app-bg/55 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${pMeta.badgeClass}`}
                          >
                            {pMeta.label}
                          </span>
                          <span className="text-xs font-semibold text-app-muted">
                            {subj?.subject_name || 'নির্বাচিত বিষয়'}
                            {topic ? ` • টপিক: ${topic.topic_name}` : ''}
                          </span>
                        </div>
                        <h3 className="mt-2 text-sm font-bold text-app-text sm:text-base">
                          {rec.action}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-app-text-secondary sm:text-sm">
                          {rec.reason}
                        </p>

                        <div className="mt-3 flex flex-wrap gap-2">
                          <Link
                            to={buildPracticeSubjectUrl(subj?.subject_slug)}
                            className="inline-flex items-center gap-1 rounded-lg bg-brand-forest px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-forest/90"
                          >
                            <span>
                              {subj?.subject_name
                                ? `${subj.subject_name} অনুশীলন`
                                : 'অনুশীলনে যান'}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>

                          <Link
                            to={buildMistakeVaultFilterUrl({
                              subjectId: rec.subject_id,
                              topicId: rec.topic_id,
                            })}
                            className="inline-flex items-center gap-1 rounded-lg border border-brand-maroon/30 bg-white px-3 py-1.5 text-xs font-semibold text-brand-maroon hover:bg-brand-cream/40"
                          >
                            <span>ভুলের খাতায় দেখুন</span>
                          </Link>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </AppShell>
  )
}
