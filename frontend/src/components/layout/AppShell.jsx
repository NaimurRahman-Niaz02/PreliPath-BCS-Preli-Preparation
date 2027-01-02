import PublicLayout from './PublicLayout'

export default function AppShell({ children }) {
  return (
    <PublicLayout showFooter={false}>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </PublicLayout>
  )
}
