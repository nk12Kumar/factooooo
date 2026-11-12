import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Minus, Square, Copy, X, Search, ChevronRight } from 'lucide-react'
import { MODULES } from '@/lib/modules'

function WindowControls() {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    void window.factoryos.win.isMaximized().then(setMaximized)
    return window.factoryos.win.onStateChange(setMaximized)
  }, [])

  const btn = 'no-drag grid h-9 w-11 place-items-center text-ink-dim transition-colors'

  return (
    <div className="flex items-center">
      <button className={`${btn} hover:bg-white/10 hover:text-ink`} onClick={() => window.factoryos.win.minimize()} title="Minimize">
        <Minus size={13} />
      </button>
      <button
        className={`${btn} hover:bg-white/10 hover:text-ink`}
        onClick={() => window.factoryos.win.toggleMaximize().then(setMaximized)}
        title={maximized ? 'Restore' : 'Maximize'}
      >
        {maximized ? <Copy size={11.5} /> : <Square size={11} />}
      </button>
      <button className={`${btn} hover:bg-danger hover:text-white`} onClick={() => window.factoryos.win.close()} title="Close">
        <X size={14} />
      </button>
    </div>
  )
}

export default function TitleBar() {
  const { pathname } = useLocation()
  const current = MODULES.find((m) => (m.path === '/' ? pathname === '/' : pathname.startsWith(m.path)))
  const [now, setNow] = useState(new Date())

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  return (
    <header className="drag-region relative z-30 flex h-10 shrink-0 items-center border-b border-line bg-void/60 pl-3 pr-0">
      <div className="flex items-center gap-2 text-[11px]">
        <span className="flex items-center gap-1.5 rounded border border-line/80 bg-white/[0.03] px-2 py-[3px] text-ink-dim">
          <span className="h-1.5 w-1.5 rounded-full bg-teal/80" />
          DEMO-PLANT-01
        </span>
        <ChevronRight size={12} className="text-ink-mute/60" />
        <span className="text-ink-dim">{current?.title ?? 'Unknown module'}</span>
      </div>

      <div className="ml-4 flex h-6 w-[240px] items-center gap-2 rounded border border-line/70 bg-void/40 px-2 text-ink-mute">
        <Search size={12} />
        <span className="text-[11px]">Search tags, orders, alarms…</span>
        <span className="ml-auto num rounded border border-line/80 px-1 text-[9px]">Stage 2</span>
      </div>

      <div className="ml-auto flex items-center gap-3">
        <span className="num text-[11px] text-ink-mute">{now.toLocaleTimeString('en-GB')}</span>
        <WindowControls />
      </div>
    </header>
  )
}
