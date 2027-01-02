import {
  ClipboardList,
  CreditCard,
  Database,
  FileQuestion,
  FolderKanban,
  History,
  LayoutDashboard,
  Settings,
  Shield,
  Sparkles,
  Tags,
  UploadCloud,
  Users,
  X,
} from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import logo from '../../assets/prelipath-logo.png'
import { ADMIN_NAV_GROUPS } from '../../utils/adminFormat'

const ICONS = {
  LayoutDashboard,
  Users,
  CreditCard,
  Database,
  FolderKanban,
  Tags,
  FileQuestion,
  UploadCloud,
  ClipboardList,
  Sparkles,
  Settings,
  History,
}

function SidebarContent({ onNavigate }) {
  const linkClass = ({ isActive }) =>
    `flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition sm:text-[13px] ${
      isActive
        ? 'bg-brand-cream text-brand-forest shadow-2xs'
        : 'text-white/85 hover:bg-white/10 hover:text-white'
    }`

  return (
    <div className="flex h-full flex-col bg-brand-forest text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
        <Link to="/admin" onClick={onNavigate} className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-cream p-1">
            <img
              src={logo}
              alt="PreliPath লোগো"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <span className="block text-sm font-bold leading-tight">PreliPath</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-cream">
              <Shield className="h-3 w-3" aria-hidden="true" />
              অ্যাডমিন পোর্টাল
            </span>
          </div>
        </Link>
      </div>

      <nav
        aria-label="অ্যাডমিন নেভিগেশন"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {ADMIN_NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-3 text-[10px] font-bold tracking-wider text-brand-cream/70 uppercase">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = ICONS[item.iconName] || LayoutDashboard
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={linkClass}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        <Link
          to="/dashboard"
          onClick={onNavigate}
          className="flex items-center justify-center rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-brand-cream transition hover:bg-white/15"
        >
          শিক্ষার্থী ড্যাশবোর্ডে যান
        </Link>
      </div>
    </div>
  )
}

export default function AdminSidebar({ isOpen = false, onClose }) {
  return (
    <>
      {/* Desktop fixed/sticky 260px sidebar */}
      <aside className="hidden w-[260px] shrink-0 lg:block">
        <div className="sticky top-0 h-dvh border-r border-app-border">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile / Tablet slide drawer */}
      {isOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="অ্যাডমিন নেভিগেশন মেনু"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <button
            type="button"
            aria-label="মেনু বন্ধ করুন"
            onClick={onClose}
            className="fixed inset-0 bg-black/45"
          />
          <div className="relative z-10 flex h-full w-[268px] flex-col shadow-xl">
            <button
              type="button"
              onClick={onClose}
              aria-label="সাইডবার বন্ধ করুন"
              className="absolute top-3.5 right-3 z-20 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <SidebarContent onNavigate={onClose} />
          </div>
        </div>
      ) : null}
    </>
  )
}
