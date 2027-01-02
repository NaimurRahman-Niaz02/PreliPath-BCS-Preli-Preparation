import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Loader2, Save, ShieldAlert } from 'lucide-react'
import AdminLayout from '../../components/admin/AdminLayout'
import { getAdminSettings, updateAdminSetting } from '../../services/api/adminService'
import { formatAdminDateTimeBn } from '../../utils/adminFormat'

export default function AdminSettingsPage({ initialSettings = null }) {
  const [settingsList, setSettingsList] = useState(initialSettings?.items || [])
  const [isLoading, setIsLoading] = useState(!initialSettings)
  const [isSavingKey, setIsSavingKey] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const [thresholdVal, setThresholdVal] = useState(2)
  const [scheduleForm, setScheduleForm] = useState({
    enabled: true,
    exam_slug: 'daily-quick-commute',
    start_time: '21:00',
    timezone: 'Asia/Dhaka',
    horizon_days: 14,
    cancelled_dates_text: '',
  })

  const hydrateForms = (items) => {
    const threshold = items.find((i) => i.setting_key === 'mistake_vault_mastery_threshold')
    if (threshold?.setting_value?.value !== undefined) {
      setThresholdVal(Number(threshold.setting_value.value))
    }
    const sched = items.find((i) => i.setting_key === 'daily_quick_commute_schedule')
    if (sched?.setting_value) {
      setScheduleForm({
        enabled: Boolean(sched.setting_value.enabled),
        exam_slug: sched.setting_value.exam_slug || 'daily-quick-commute',
        start_time: sched.setting_value.start_time || '21:00',
        timezone: sched.setting_value.timezone || 'Asia/Dhaka',
        horizon_days: Number(sched.setting_value.horizon_days || 14),
        cancelled_dates_text: Array.isArray(sched.setting_value.cancelled_dates)
          ? sched.setting_value.cancelled_dates.join(', ')
          : '',
      })
    }
  }

  const loadSettings = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const res = await getAdminSettings()
      const items = Array.isArray(res?.items) ? res.items : []
      setSettingsList(items)
      hydrateForms(items)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'প্ল্যাটফর্ম সেটিংস লোড করা যায়নি।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (initialSettings !== null) {
      hydrateForms(initialSettings.items || [])
      return
    }
    loadSettings()
  }, [initialSettings, loadSettings])

  const saveThreshold = async (event) => {
    event.preventDefault()
    setIsSavingKey('mistake_vault_mastery_threshold')
    setErrorMessage('')
    setSuccessMessage('')
    try {
      await updateAdminSetting('mistake_vault_mastery_threshold', {
        value: Number(thresholdVal),
      })
      setSuccessMessage('ভুলের খাতার মাস্টারি থ্রেশহোল্ড সংরক্ষিত হয়েছে।')
      await loadSettings()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'সেটিংস সংরক্ষণ ব্যর্থ হয়েছে।')
    } finally {
      setIsSavingKey('')
    }
  }

  const saveSchedule = async (event) => {
    event.preventDefault()
    setIsSavingKey('daily_quick_commute_schedule')
    setErrorMessage('')
    setSuccessMessage('')
    try {
      const cancelledDates = scheduleForm.cancelled_dates_text
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      await updateAdminSetting('daily_quick_commute_schedule', {
        enabled: Boolean(scheduleForm.enabled),
        exam_slug: scheduleForm.exam_slug.trim(),
        start_time: scheduleForm.start_time.trim(),
        timezone: scheduleForm.timezone.trim(),
        horizon_days: Number(scheduleForm.horizon_days),
        cancelled_dates: cancelledDates,
      })
      setSuccessMessage('দৈনিক Quick Commute সময়সূচি সংরক্ষিত হয়েছে।')
      await loadSettings()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'সময়সূচি সংরক্ষণ ব্যর্থ হয়েছে।')
    } finally {
      setIsSavingKey('')
    }
  }

  const thresholdMeta = settingsList.find(
    (i) => i.setting_key === 'mistake_vault_mastery_threshold'
  )
  const scheduleMeta = settingsList.find(
    (i) => i.setting_key === 'daily_quick_commute_schedule'
  )

  return (
    <AdminLayout>
      <div className="space-y-6">
        <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
          <h1 className="text-xl font-bold text-app-text">প্ল্যাটফর্ম সেটিংস</h1>
          <p className="mt-1 text-xs text-app-muted sm:text-sm">
            শুধুমাত্র অনুমোদিত রানটাইম কনফিগারেশন পরিবর্তনযোগ্য। পরিবেশগত গোপন কী (API keys, DB URL, JWT secret) এখানে প্রদর্শিত বা সম্পাদিত হয় না।
          </p>
        </section>

        {errorMessage ? (
          <div role="alert" className="rounded-2xl border border-app-error/30 bg-red-50 p-4 text-xs font-semibold text-app-error">
            {errorMessage}
          </div>
        ) : null}

        {successMessage ? (
          <div className="flex items-center gap-2 rounded-2xl border border-brand-sage/45 bg-emerald-50 p-4 text-xs font-semibold text-brand-forest">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
        ) : null}

        {isLoading ? (
          <div className="flex min-h-[180px] items-center justify-center gap-2 rounded-2xl border border-app-border bg-app-surface p-6 text-sm text-app-muted">
            <Loader2 className="h-5 w-5 animate-spin text-brand-forest" aria-hidden="true" />
            <span>সেটিংস লোড হচ্ছে...</span>
          </div>
        ) : (
          <>
            {/* Mistake Vault Threshold */}
            <form
              onSubmit={saveThreshold}
              className="space-y-4 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-app-text">
                    ভুলের খাতা মাস্টারি থ্রেশহোল্ড (mistake_vault_mastery_threshold)
                  </h2>
                  <p className="mt-0.5 text-xs text-app-muted">
                    একটি প্রশ্ন আয়ত্তে (Mastered) আসতে পরপর কতবার সঠিক উত্তর দিতে হবে (১ থেকে ২০)।
                  </p>
                </div>
                {thresholdMeta ? (
                  <span className="text-[11px] text-app-muted">
                    আপডেট: {formatAdminDateTimeBn(thresholdMeta.updated_at)}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="number"
                  min={1}
                  max={20}
                  required
                  value={thresholdVal}
                  onChange={(e) => setThresholdVal(e.target.value)}
                  className="w-28 rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm font-bold text-app-text"
                />
                <button
                  type="submit"
                  disabled={isSavingKey === 'mistake_vault_mastery_threshold'}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>থ্রেশহোল্ড সংরক্ষণ করুন</span>
                </button>
              </div>
            </form>

            {/* Daily Quick Commute Schedule */}
            <form
              onSubmit={saveSchedule}
              className="space-y-4 rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-app-text">
                    দৈনিক Quick Commute সময়সূচি (daily_quick_commute_schedule)
                  </h2>
                  <p className="mt-0.5 text-xs text-app-muted">
                    ল্যান্ডিং পেজ ও পরীক্ষার সময়সূচির কেন্দ্রীয় দৈনিক কনফিগারেশন।
                  </p>
                </div>
                {scheduleMeta ? (
                  <span className="text-[11px] text-app-muted">
                    আপডেট: {formatAdminDateTimeBn(scheduleMeta.updated_at)}
                  </span>
                ) : null}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-app-text">
                <input
                  type="checkbox"
                  checked={scheduleForm.enabled}
                  onChange={(e) =>
                    setScheduleForm((p) => ({ ...p, enabled: e.target.checked }))
                  }
                />
                <span>দৈনিক Quick Commute সক্রিয় রাখুন</span>
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="space-y-1 text-xs font-semibold text-app-text">
                  <span>Exam Slug *</span>
                  <input
                    required
                    value={scheduleForm.exam_slug}
                    onChange={(e) =>
                      setScheduleForm((p) => ({ ...p, exam_slug: e.target.value }))
                    }
                    className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                  />
                </label>

                <label className="space-y-1 text-xs font-semibold text-app-text">
                  <span>শুরুর সময় (HH:MM) *</span>
                  <input
                    required
                    pattern="([01]\d|2[0-3]):[0-5]\d"
                    value={scheduleForm.start_time}
                    onChange={(e) =>
                      setScheduleForm((p) => ({ ...p, start_time: e.target.value }))
                    }
                    placeholder="21:00"
                    className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                  />
                </label>

                <label className="space-y-1 text-xs font-semibold text-app-text">
                  <span>টাইমজোন *</span>
                  <input
                    required
                    value={scheduleForm.timezone}
                    onChange={(e) =>
                      setScheduleForm((p) => ({ ...p, timezone: e.target.value }))
                    }
                    className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                  />
                </label>

                <label className="space-y-1 text-xs font-semibold text-app-text">
                  <span>আসন্ন দিন (Horizon Days) *</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={scheduleForm.horizon_days}
                    onChange={(e) =>
                      setScheduleForm((p) => ({ ...p, horizon_days: e.target.value }))
                    }
                    className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs font-semibold text-app-text">
                <span>বাতিলকৃত তারিখ (কমা দিয়ে YYYY-MM-DD, ঐচ্ছিক)</span>
                <input
                  value={scheduleForm.cancelled_dates_text}
                  onChange={(e) =>
                    setScheduleForm((p) => ({ ...p, cancelled_dates_text: e.target.value }))
                  }
                  placeholder="2027-02-21, 2027-03-26"
                  className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm"
                />
              </label>

              <button
                type="submit"
                disabled={isSavingKey === 'daily_quick_commute_schedule'}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>সময়সূচি সংরক্ষণ করুন</span>
              </button>
            </form>

            <section className="flex items-start gap-2 rounded-2xl border border-app-border bg-app-surface p-4 text-xs text-app-muted">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-brand-maroon" aria-hidden="true" />
              <span>
                নিরাপত্তার স্বার্থে Database URL, JWT secret, Gemini API key, AgentMail API key বা Google OAuth secret অ্যাডমিন প্যানেল থেকে দেখা বা পরিবর্তন করা যায় না।
              </span>
            </section>
          </>
        )}
      </div>
    </AdminLayout>
  )
}
