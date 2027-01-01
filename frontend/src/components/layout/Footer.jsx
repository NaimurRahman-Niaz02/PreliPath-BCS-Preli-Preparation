import { Link } from 'react-router-dom'
import logo from '../../assets/prelipath-logo.png'

export default function Footer({ isAuthenticated = false }) {
  return (
    <footer className="border-t border-app-border bg-app-surface py-8">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-sm space-y-2">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-cream p-1">
                <img
                  src={logo}
                  alt="PreliPath লোগো"
                  className="h-full w-full object-contain"
                />
              </div>
              <span className="text-base font-bold text-brand-forest">
                PreliPath
              </span>
            </Link>
            <p className="text-xs leading-relaxed text-app-muted">
              বিসিএস প্রিলিমিনারি প্রস্তুতিকে আরও গোছানো ও আত্মবিশ্বাসী করতে বাংলাদেশের শিক্ষার্থীদের জন্য তৈরি একটি আধুনিক প্রস্তুতি প্ল্যাটফর্ম।
            </p>
          </div>

          <nav
            aria-label="ফুটার নেভিগেশন"
            className="grid grid-cols-2 gap-x-8 gap-y-2 text-xs font-medium text-app-text sm:flex sm:flex-wrap sm:items-center sm:gap-5"
          >
            <Link to="/" className="hover:text-brand-forest hover:underline">
              হোম
            </Link>
            <Link to="/exams" className="hover:text-brand-forest hover:underline">
              পরীক্ষা
            </Link>
            <Link to="/practice" className="hover:text-brand-forest hover:underline">
              অনুশীলন
            </Link>
            <Link to="/plans" className="hover:text-brand-forest hover:underline">
              সাবস্ক্রিপশন প্ল্যান
            </Link>
            <Link
              to={isAuthenticated ? '/account' : '/login'}
              className="hover:text-brand-forest hover:underline"
            >
              {isAuthenticated ? 'অ্যাকাউন্ট' : 'লগইন'}
            </Link>
            <Link to="/setup" className="text-app-muted hover:text-brand-forest hover:underline">
              সিস্টেম স্ট্যাটাস
            </Link>
          </nav>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-app-border pt-4 text-[11px] text-app-muted">
          <span>© ২০২৭ PreliPath। সর্বস্বত্ব সংরক্ষিত।</span>
          <span>বিসিএস প্রস্তুতির সঠিক পথ</span>
        </div>
      </div>
    </footer>
  )
}
