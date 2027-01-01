import { useEffect, useState } from 'react'
import { Timer } from 'lucide-react'
import { computeLiveCountdown } from '../../utils/examFormat'

export default function ExamCountdown({
  startsAtUtc,
  endsAtUtc,
  isWithinWindow = false,
  secondsUntilStart = 0,
  secondsUntilEnd = 0,
  serverOffsetMs = 0,
  compact = false,
}) {
  const [tickNow, setTickNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => {
      setTickNow(Date.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const countdown = computeLiveCountdown(
    {
      startsAtUtc,
      endsAtUtc,
      isWithinWindow,
      secondsUntilStart,
      secondsUntilEnd,
    },
    serverOffsetMs,
    tickNow
  )

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold ${
        countdown.phase === 'started'
          ? 'text-brand-forest'
          : 'text-brand-maroon'
      } ${compact ? 'text-xs' : 'text-xs sm:text-sm'}`}
    >
      <Timer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{countdown.label}</span>
    </span>
  )
}
