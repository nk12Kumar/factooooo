import { Routes, Route, Navigate } from 'react-router-dom'
import Sidebar from '@/components/Sidebar'
import TitleBar from '@/components/TitleBar'
import StatusStrip from '@/components/StatusStrip'
import ModuleShell from '@/components/ModuleShell'
import Overview from '@/pages/Overview'
import { MODULES } from '@/lib/modules'
import { useSystemInfo } from '@/hooks/useSystemInfo'

export default function App() {
  const { info, loading, reprobe } = useSystemInfo()

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="min-w-0 flex-1 overflow-y-auto">
          <Routes>
            {MODULES.map((m) => (
              <Route
                key={m.id}
                path={m.path}
                element={
                  m.id === 'overview' ? (
                    <Overview info={info} loading={loading} onReprobe={reprobe} />
                  ) : (
                    <ModuleShell module={m} />
                  )
                }
              />
            ))}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
      <StatusStrip info={info} />
    </div>
  )
}
