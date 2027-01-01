import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'

export default function BackToTopButton() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      setVisible(window.scrollY > 360)
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  if (!visible) {
    return null
  }

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="উপরে ফিরে যান"
      className="fixed right-4 bottom-5 z-30 inline-flex items-center gap-1.5 rounded-full border border-app-border bg-brand-maroon px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition-transform hover:scale-105"
    >
      <ArrowUp className="h-4 w-4" aria-hidden="true" />
      <span className="hidden sm:inline">উপরে যান</span>
    </button>
  )
}
