import { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import Sidebar from '@/components/Sidebar'
import TitleBar from '@/components/TitleBar'
import StatusStrip from '@/components/StatusStrip'
import GuidePalette from '@/components/GuidePalette'
import Maintenance from '@/pages/Maintenance'
import { useSystemInfo } from '@/hooks/useSystemInfo'
import { useUi } from '@/store/ui'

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
      <GuidePalette />
    </div>
  )
}
