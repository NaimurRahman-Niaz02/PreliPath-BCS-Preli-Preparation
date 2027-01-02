import { useState } from 'react'
import AdminBreadcrumbs from './AdminBreadcrumbs'
import AdminHeader from './AdminHeader'
import AdminSidebar from './AdminSidebar'

export default function AdminLayout({ children }) {
  const [drawerOpen, setDrawerOpen] = useState(false)

  return (
    <div className="flex min-h-dvh bg-app-bg text-app-text">
      <AdminSidebar isOpen={drawerOpen} onClose={() => setDrawerOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        <AdminHeader onOpenDrawer={() => setDrawerOpen(true)} />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 lg:px-8">
          <AdminBreadcrumbs />
          {children}
        </main>
      </div>
    </div>
  )
}
