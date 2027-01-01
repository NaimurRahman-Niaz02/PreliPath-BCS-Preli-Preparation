import { useEffect, useRef, useState } from 'react'
import { Timer } from 'lucide-react'
import {
  computeDeadlineRemainingSeconds,
  formatClockTimer,
} from '../../utils/examFormat'

export default function StickyExamTimer({
  expiresAtUtc,
  serverOffsetMs = 0,
  onExpire = null,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  const expiredFiredRef = useRef(false)

  useEffect(() => {
    expiredFiredRef.current = false
  }, [expiresAtUtc])

  useEffect(() => {
    const tick = () => setNowMs(Date.now())
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [])

  const remainingSeconds = computeDeadlineRemainingSeconds(
    expiresAtUtc,
    serverOffsetMs,
    nowMs
  )

  useEffect(() => {
    if (remainingSeconds <= 0 && expiresAtUtc && !expiredFiredRef.current) {
      expiredFiredRef.current = true
      if (onExpire) onExpire()
    }
  }, [expiresAtUtc, onExpire, remainingSeconds])

  const isUrgent = remainingSeconds <= 300

  return (
    <div
      aria-label="বাকি সময়"
      aria-live="off"
      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-bold tabular-nums sm:text-base ${
        isUrgent
          ? 'border-app-error/45 bg-red-50 text-app-error'
          : 'border-brand-maroon/25 bg-brand-cream/70 text-brand-maroon'
      }`}
    >
      <Timer className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{formatClockTimer(remainingSeconds)}</span>
    </div>
  )
}
