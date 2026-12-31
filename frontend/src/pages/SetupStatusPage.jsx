import { useCallback, useEffect, useState } from 'react'
import { Check, Layers, Server } from 'lucide-react'
import logo from '../assets/prelipath-logo.png'
import BackendStatusIndicator from '../components/common/BackendStatusIndicator'
import { API_BASE_URL } from '../services/api/apiClient'
import { checkBackendHealth } from '../services/api/healthService'

export default function SetupStatusPage() {
  const [status, setStatus] = useState('checking')
  const [healthData, setHealthData] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')

  const verifyConnection = useCallback(async () => {
    setStatus('checking')
    setErrorMessage('')

    try {
      const data = await checkBackendHealth()
      setHealthData(data)
      setStatus('connected')
    } catch (error) {
      setHealthData(null)
      setStatus('disconnected')
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'ব্যাকএন্ড সার্ভারের সাথে যোগাযোগ করা যায়নি।'
      )
    }
  }, [])

  useEffect(() => {
    verifyConnection()
  }, [verifyConnection])

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-app-bg px-4 py-10 text-app-text">
      <section className="w-full max-w-2xl overflow-hidden rounded-2xl border border-app-border bg-app-surface shadow-sm">
        <div className="border-b border-app-border bg-brand-forest px-6 py-7 text-white sm:px-8">
          <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-brand-cream p-2.5 shadow-sm">
              <img
                src={logo}
                alt="PreliPath লোগো"
                className="h-full w-full object-contain"
              />
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center rounded-full bg-brand-cream/20 px-3 py-0.5 text-xs font-medium text-brand-cream">
                প্রজেক্ট ফাউন্ডেশন সেটআপ
              </span>
              <h1 className="text-3xl font-bold tracking-tight text-white">
                PreliPath
              </h1>
              <p className="text-base font-medium text-brand-cream">
                বিসিএস প্রস্তুতির সঠিক পথ।
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-6 p-6 sm:p-8">
          <div className="rounded-xl border border-app-border bg-app-bg p-5">
            <div className="mb-3 flex items-center gap-2 text-brand-maroon">
              <Layers className="h-4 w-4" aria-hidden="true" />
              <h2 className="text-sm font-semibold">
                প্রাথমিক সেটআপ অবস্থা
              </h2>
            </div>

            <ul className="space-y-2.5 text-sm text-app-text">
              <li className="flex items-center gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-sage/20 text-brand-forest">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>React + Vite + Tailwind CSS v4 ফ্রন্টএন্ড প্রস্তুত</span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-sage/20 text-brand-forest">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>Hind Siliguri বাংলা টাইপোগ্রাফি ও ব্র্যান্ড থিম কনফিগার করা হয়েছে</span>
              </li>
              <li className="flex items-center gap-2.5 text-app-muted">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-cream text-brand-maroon">
                  <Server className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>
                  API বেস URL:{' '}
                  <code className="rounded bg-app-surface px-1.5 py-0.5 font-mono text-xs text-app-text border border-app-border">
                    {API_BASE_URL}
                  </code>
                </span>
              </li>
            </ul>
          </div>

          <BackendStatusIndicator
            status={status}
            healthData={healthData}
            errorMessage={errorMessage}
            onRetry={verifyConnection}
          />
        </div>
      </section>
    </main>
  )
}
