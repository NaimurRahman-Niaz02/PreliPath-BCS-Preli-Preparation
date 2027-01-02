import { useState } from 'react'
import { Calendar, Clock, Loader2, Sparkles, SlidersHorizontal } from 'lucide-react'
import { toBanglaDigits } from '../../../utils/practiceFormat'
import {
  STUDY_DURATION_OPTIONS,
  STUDY_INTENSITY_OPTIONS,
  WEEKDAY_OPTIONS,
} from '../../../utils/studyPlanFormat'

const DAILY_MINUTE_PRESETS = [30, 60, 90, 120, 180]

export default function StudyPlanSetupForm({
  subjects = [],
  hasExistingActivePlan = false,
  isGenerating = false,
  onSubmit,
  onCancel = null,
}) {
  const [durationDays, setDurationDays] = useState(7)
  const [availableMinutes, setAvailableMinutes] = useState(90)
  const [studyWeekdays, setStudyWeekdays] = useState([0, 1, 2, 3, 4, 5, 6])
  const [intensity, setIntensity] = useState('balanced')
  const [focusSubjectIds, setFocusSubjectIds] = useState([])
  const [targetExamDate, setTargetExamDate] = useState('')
  const [forceRegenerate, setForceRegenerate] = useState(hasExistingActivePlan)
  const [validationError, setValidationError] = useState('')

  const toggleWeekday = (weekdayValue) => {
    setValidationError('')
    setStudyWeekdays((prev) =>
      prev.includes(weekdayValue)
        ? prev.filter((item) => item !== weekdayValue)
        : [...prev, weekdayValue].sort((a, b) => a - b)
    )
  }

  const toggleFocusSubject = (subjectId) => {
    setValidationError('')
    setFocusSubjectIds((prev) => {
      if (prev.includes(subjectId)) {
        return prev.filter((id) => id !== subjectId)
      }
      if (prev.length >= 10) return prev
      return [...prev, subjectId]
    })
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (isGenerating) return

    const mins = Number(availableMinutes)
    if (!Number.isInteger(mins) || mins < 15 || mins > 720) {
      setValidationError('দৈনিক পড়াশোনার সময় ১৫ থেকে ৭২০ মিনিটের মধ্যে হতে হবে।')
      return
    }
    if (studyWeekdays.length === 0) {
      setValidationError('সপ্তাহে অন্তত ১টি পড়াশোনার দিন নির্বাচন করুন।')
      return
    }

    if (targetExamDate) {
      const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })
      if (targetExamDate < todayIso) {
        setValidationError('লক্ষ্য পরীক্ষার তারিখ আজকের তারিখের আগের হতে পারে না।')
        return
      }
    }

    setValidationError('')
    onSubmit?.({
      duration_days: durationDays,
      available_minutes_per_day: mins,
      study_weekdays: studyWeekdays,
      intensity,
      focus_subject_ids: focusSubjectIds,
      target_exam_date: targetExamDate || null,
      language: 'bn',
      force_regenerate: forceRegenerate || hasExistingActivePlan,
    })
  }

  const todayMinDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-forest">
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>ব্যক্তিগতকৃত পরিকল্পনা সেটআপ</span>
          </span>
          <h2 className="mt-1 text-lg font-bold text-app-text">
            {hasExistingActivePlan ? 'নতুন স্টাডি প্ল্যান তৈরি করুন' : 'তোমার স্টাডি প্ল্যান সাজাও'}
          </h2>
        </div>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[36px] rounded-xl border border-app-border bg-app-bg px-3 py-1.5 text-xs font-semibold text-app-text-secondary hover:bg-app-surface"
          >
            বাতিল করুন
          </button>
        ) : null}
      </div>

      {/* Duration selector */}
      <fieldset className="space-y-2">
        <legend className="text-xs font-bold text-app-text sm:text-sm">
          পরিকল্পনার মেয়াদ
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {STUDY_DURATION_OPTIONS.map((opt) => {
            const active = durationDays === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDurationDays(opt.value)}
                aria-pressed={active}
                className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? 'border-brand-forest bg-brand-forest text-white'
                    : 'border-app-border bg-app-bg text-app-text-secondary hover:border-brand-sage'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </fieldset>

      {/* Daily study minutes */}
      <div className="space-y-2">
        <label
          htmlFor="study-minutes-input"
          className="flex items-center gap-1.5 text-xs font-bold text-app-text sm:text-sm"
        >
          <Clock className="h-4 w-4 text-brand-forest" aria-hidden="true" />
          <span>প্রতিদিন পড়ার সময় (মিনিট)</span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {DAILY_MINUTE_PRESETS.map((preset) => {
            const active = Number(availableMinutes) === preset
            return (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setValidationError('')
                  setAvailableMinutes(preset)
                }}
                aria-pressed={active}
                className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'border-brand-forest bg-brand-forest text-white'
                    : 'border-app-border bg-app-bg text-app-text-secondary hover:border-brand-sage'
                }`}
              >
                {toBanglaDigits(preset)} মিনিট
              </button>
            )
          })}
          <input
            id="study-minutes-input"
            type="number"
            min={15}
            max={720}
            value={availableMinutes}
            onChange={(e) => {
              setValidationError('')
              setAvailableMinutes(e.target.value)
            }}
            className="w-24 rounded-xl border border-app-border bg-white px-3 py-2 text-xs font-semibold text-app-text focus:border-brand-forest focus:outline-none sm:text-sm"
          />
        </div>
      </div>

      {/* Study weekdays */}
      <fieldset className="space-y-2">
        <legend className="text-xs font-bold text-app-text sm:text-sm">
          সপ্তাহের কোন দিনগুলোতে পড়তে চাও?
        </legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAY_OPTIONS.map((day) => {
            const selected = studyWeekdays.includes(day.value)
            return (
              <button
                key={day.value}
                type="button"
                onClick={() => toggleWeekday(day.value)}
                aria-pressed={selected}
                aria-label={day.fullLabel}
                className={`min-h-[40px] min-w-[52px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  selected
                    ? 'border-brand-forest bg-brand-forest/10 text-brand-forest'
                    : 'border-app-border bg-app-bg text-app-muted hover:border-brand-sage/60'
                }`}
              >
                {day.shortLabel}
              </button>
            )
          })}
        </div>
      </fieldset>

      {/* Intensity */}
      <fieldset className="space-y-2">
        <legend className="text-xs font-bold text-app-text sm:text-sm">
          পড়াশোনার গতি (Intensity)
        </legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {STUDY_INTENSITY_OPTIONS.map((opt) => {
            const active = intensity === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setIntensity(opt.value)}
                aria-pressed={active}
                className={`rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-brand-forest bg-brand-forest/5'
                    : 'border-app-border bg-app-bg hover:border-brand-sage'
                }`}
              >
                <span className="block text-xs font-bold text-app-text sm:text-sm">
                  {opt.label}
                </span>
                <span className="mt-1 block text-[11px] leading-relaxed text-app-text-secondary">
                  {opt.description}
                </span>
              </button>
            )
          })}
        </div>
      </fieldset>

      {/* Optional focus subjects */}
      {subjects.length > 0 ? (
        <fieldset className="space-y-2">
          <legend className="text-xs font-bold text-app-text sm:text-sm">
            অগ্রাধিকার বিষয় (ঐচ্ছিক)
          </legend>
          <div className="flex flex-wrap gap-2">
            {subjects.map((subject) => {
              const selected = focusSubjectIds.includes(subject.id)
              return (
                <button
                  key={subject.id}
                  type="button"
                  onClick={() => toggleFocusSubject(subject.id)}
                  aria-pressed={selected}
                  className={`min-h-[36px] rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    selected
                      ? 'border-brand-maroon bg-brand-maroon text-white'
                      : 'border-app-border bg-app-bg text-app-text-secondary hover:border-brand-sage'
                  }`}
                >
                  {subject.name_bn || subject.name_en}
                </button>
              )
            })}
          </div>
        </fieldset>
      ) : null}

      {/* Optional target exam date */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="target-exam-date-input"
            className="flex items-center gap-1.5 text-xs font-bold text-app-text sm:text-sm"
          >
            <Calendar className="h-4 w-4 text-brand-forest" aria-hidden="true" />
            <span>লক্ষ্য পরীক্ষার তারিখ (ঐচ্ছিক)</span>
          </label>
          <input
            id="target-exam-date-input"
            type="date"
            min={todayMinDate}
            value={targetExamDate}
            onChange={(e) => {
              setValidationError('')
              setTargetExamDate(e.target.value)
            }}
            className="w-full rounded-xl border border-app-border bg-white px-3 py-2 text-xs font-medium text-app-text focus:border-brand-forest focus:outline-none sm:text-sm"
          />
        </div>

        {hasExistingActivePlan ? (
          <div className="flex items-end">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-app-border bg-app-bg px-3 py-2.5 text-xs font-medium text-app-text-secondary">
              <input
                type="checkbox"
                checked={forceRegenerate}
                onChange={(e) => setForceRegenerate(e.target.checked)}
                className="h-4 w-4 rounded border-app-border text-brand-forest"
              />
              <span>পূর্বের সক্রিয় প্ল্যান আর্কাইভ করে নতুন প্ল্যান তৈরি করুন</span>
            </label>
          </div>
        ) : null}
      </div>

      {validationError ? (
        <p role="alert" className="rounded-xl border border-app-error/30 bg-red-50 px-3 py-2 text-xs font-semibold text-app-error">
          {validationError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-app-border pt-4">
        <button
          type="submit"
          disabled={isGenerating}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-maroon px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-maroon/90 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>AI স্টাডি প্ল্যান তৈরি হচ্ছে...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>
                {hasExistingActivePlan ? 'নতুন স্টাডি প্ল্যান তৈরি করুন' : 'স্টাডি প্ল্যান তৈরি করুন'}
              </span>
            </>
          )}
        </button>
      </div>
    </form>
  )
}
