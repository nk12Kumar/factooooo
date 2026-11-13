import { lazy, Suspense, useEffect, useState } from 'react'
import Sidebar, { type View } from '@/components/Sidebar'
import TitleBar from '@/components/TitleBar'
import StatusStrip from '@/components/StatusStrip'
import ErrorBoundary from '@/components/ErrorBoundary'
import Dashboard from '@/pages/Dashboard'
import Tasks from '@/pages/Tasks'
import Machines from '@/pages/Machines'
import Calendar from '@/pages/Calendar'
import Reports from '@/pages/Reports'
import Settings from '@/pages/Settings'
import { useSystemInfo } from '@/hooks/useSystemInfo'
import type { CurrentUser, SearchHit } from '@shared/types'
import { useUi } from '@/store/ui'
import { applyAppearance } from '@/lib/appearance'

// The assistant panel is only needed once the user opens it (Ctrl+K), so it is not part of the
// initial bundle — the workspace should paint before anything else competes for the main thread.
const SearchPalette = lazy(() => import('@/components/SearchPalette'))

export default function App() {
  const { info } = useSystemInfo()
  const [view, setView] = useState<View>('dashboard')
  const [user, setUser] = useState<CurrentUser | null>(null)
  const [pick, setPick] = useState<{ kind: 'machine' | 'task'; id: number; at: number } | null>(null)

  useEffect(() => {
    void window.factooooo.settings.get().then((s) => {
      setUser(s.user ?? null)
      // The database remembers how this plant likes the app to look; the cache is only for the first paint.
      if (s.ui) applyAppearance(s.ui)
    })
  }, [])
  const openPalette = useUi((s) => s.openPalette)
  const paletteOpen = useUi((s) => s.paletteOpen)
  const closePalette = useUi((s) => s.closePalette)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (paletteOpen) closePalette()
        else openPalette(null)
      }
      if (e.key === 'Escape' && paletteOpen) closePalette()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [paletteOpen, openPalette, closePalette])

  return (
    <ErrorBoundary>
      <div className="flex h-screen flex-col overflow-hidden">
        <TitleBar />
        <div className="flex min-h-0 flex-1">
          <Sidebar view={view} onView={setView} user={user} onUser={setUser} />
          <main
            className={`min-w-0 flex-1 overflow-y-auto ${view === 'legacy' ? 'bg-void' : 'bg-slate-50'}`}
          >
            {view === 'dashboard' && <Dashboard />}
            {view === 'tasks' && (
              <Tasks user={user} focusTaskId={pick?.kind === 'task' ? pick.id : null} pickAt={pick?.at} />
            )}
            {view === 'machines' && <Machines initialMachineId={pick?.kind === 'machine' ? pick.id : null} />}
            {view === 'calendar' && <Calendar />}
            {view === 'reports' && <Reports />}
            {view === 'settings' && <Settings />}
          </main>
        </div>
        <StatusStrip info={info} />
        {paletteOpen && (
          <Suspense fallback={null}>
            <SearchPalette
              onClose={closePalette}
              onPick={(hit: SearchHit) => {
                setView(hit.kind === 'machine' ? 'machines' : 'tasks')
                setPick({ kind: hit.kind, id: hit.id, at: Date.now() })
                closePalette()
              }}
            />
          </Suspense>
        )}
      </div>
    </ErrorBoundary>
  )
}
