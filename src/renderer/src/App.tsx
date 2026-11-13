import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import Sidebar from '@/components/Sidebar'
import TitleBar from '@/components/TitleBar'
import StatusStrip from '@/components/StatusStrip'
import ErrorBoundary from '@/components/ErrorBoundary'
import Maintenance from '@/pages/Maintenance'
import { useSystemInfo } from '@/hooks/useSystemInfo'
import { useUi } from '@/store/ui'

// The assistant panel is only needed once the user opens it (Ctrl+K), so it is not part of the
// initial bundle — the workspace should paint before anything else competes for the main thread.
const GuidePalette = lazy(() => import('@/components/GuidePalette'))

export default function App() {
  const { info } = useSystemInfo()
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
          <Sidebar />
          <main className="min-w-0 flex-1 overflow-y-auto">
            <Routes>
              <Route path="/" element={<Maintenance />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
        <StatusStrip info={info} />
        <Suspense fallback={null}>
          <GuidePalette />
        </Suspense>
      </div>
    </ErrorBoundary>
  )
}
