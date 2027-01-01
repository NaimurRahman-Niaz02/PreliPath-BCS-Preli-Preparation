import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Award,
  Calendar,
  Clock,
  FileText,
  Timer,
} from 'lucide-react'
import { Link } from 'react-router-dom'

function toBanglaDigits(value) {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']
  return String(value).replace(/\d/g, (d) => digits[Number(d)])
}

function computeTodaysExamSchedule() {
  const now = new Date()
  const dhakaDateText = new Intl.DateTimeFormat('bn-BD', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(now)

  // Compute remaining time until the scheduled 21:00 Asia/Dhaka daily exam slot
  const dhakaParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dhaka',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now)

  const getPart = (type) =>
    Number(dhakaParts.find((part) => part.type === type)?.value || 0)

  const currentSeconds =
    getPart('hour') * 3600 + getPart('minute') * 60 + getPart('second')
  const targetSeconds = 21 * 3600 // 9:00 PM Asia/Dhaka
  const remainingSeconds =
    targetSeconds > currentSeconds
      ? targetSeconds - currentSeconds
      : 24 * 3600 - currentSeconds + targetSeconds

  const hours = Math.floor(remainingSeconds / 3600)
  const minutes = Math.floor((remainingSeconds % 3600) / 60)
  const timeLeftLabel =
    hours > 0
      ? `${toBanglaDigits(hours)} ঘণ্টা ${toBanglaDigits(minutes)} মিনিট বাকি`
      : `${toBanglaDigits(minutes)} মিনিট বাকি`

  return {
    dateLabel: dhakaDateText,
    timeLeftLabel,
  }
}

export default function TodaysExamSection() {
  const [schedule, setSchedule] = useState(() => computeTodaysExamSchedule())

  useEffect(() => {
    const timer = setInterval(() => {
      setSchedule(computeTodaysExamSchedule())
    }, 60000)
    return () => clearInterval(timer)
  }, [])

  return (
    <section className="py-10 sm:py-12">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="rounded-2xl border border-brand-maroon/25 bg-app-surface p-5 shadow-xs sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-app-border pb-4">
            <div>
              <h2 className="text-xl font-bold text-brand-maroon sm:text-2xl">
                আজকের পরীক্ষা
              </h2>
              <p className="mt-0.5 text-xs text-app-muted sm:text-sm">
                নির্ধারিত দৈনিক মডেল টেস্ট সময়সূচি ও মানবণ্টন
              </p>
            </div>

            <Link
              to="/exams"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-maroon/90 sm:text-sm"
            >
              <span>পরীক্ষা দেখুন</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-app-muted">
                <Calendar className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                <span>তারিখ</span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-app-text">
                {schedule.dateLabel}
              </p>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-app-muted">
                <Timer className="h-4 w-4 text-brand-maroon" aria-hidden="true" />
                <span>শুরু হতে বাকি</span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-brand-maroon">
                {schedule.timeLeftLabel}
              </p>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-app-muted">
                <Clock className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                <span>পরীক্ষার সময়কাল</span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-app-text">
                ৩০ মিনিট / ৬০ মিনিট
              </p>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-app-muted">
                <Award className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                <span>পূর্ণমান</span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-app-text">
                ৫০ / ১০০ নম্বর (+১, -০.৫)
              </p>
            </div>
          </div>

          <div className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-app-border bg-brand-cream/40 p-3.5 text-xs leading-relaxed text-app-text sm:text-sm">
            <FileText
              className="mt-0.5 h-4 w-4 shrink-0 text-brand-maroon"
              aria-hidden="true"
            />
            <p>
              <strong className="text-brand-maroon">নোট:</strong>{' '}
              নির্ধারিত বিশেষ টপিক, একাধিক টপিকের সমন্বয় অথবা সম্পূর্ণ সিলেবাসের ওপর ভিত্তি করে পরীক্ষা পরিচালিত হবে। পরীক্ষা মডিউল চালু হলে এখানে লাইভ সক্রিয় পরীক্ষার তথ্য প্রদর্শিত হবে।
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
