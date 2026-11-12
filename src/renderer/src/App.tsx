import { Routes, Route, Navigate } from 'react-router-dom'
import Sidebar from '@/components/Sidebar'
import TitleBar from '@/components/TitleBar'
import StatusStrip from '@/components/StatusStrip'
import Maintenance from '@/pages/Maintenance'
import { useSystemInfo } from '@/hooks/useSystemInfo'

export default function App() {
  const { info } = useSystemInfo()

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
    </div>
  )
}
