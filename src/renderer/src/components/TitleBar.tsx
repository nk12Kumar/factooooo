import { useEffect, useState } from 'react'
import { Minus, Square, Copy, X, ChevronRight, Search } from 'lucide-react'
import { useUi } from '@/store/ui'

const isMac = typeof window !== 'undefined' && (window as { factoooooPlatform?: string }).factoooooPlatform === 'darwin'

/** macOS supplies its own traffic lights; drawing a second set would be wrong twice over. */
function WindowControls() {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    void window.factooooo.win.isMaximized().then(setMaximized)
    return window.factooooo.win.onStateChange(setMaximized)
  }, [])

  const btn = 'no-drag grid h-9 w-11 place-items-center text-ink-dim transition-colors'

  return (
    <div className="flex items-center">
      <button className={`${btn} hover:bg-white/10 hover:text-ink`} onClick={() => window.factooooo.win.minimize()} title="Minimize">
        <Minus size={13} />
      </button>
      <button
        className={`${btn} hover:bg-white/10 hover:text-ink`}
        onClick={() => window.factooooo.win.toggleMaximize().then(setMaximized)}
        title={maximized ? 'Restore' : 'Maximize'}
      >
        {maximized ? <Copy size={11.5} /> : <Square size={11} />}
      </button>
      <button className={`${btn} hover:bg-danger hover:text-white`} onClick={() => window.factooooo.win.close()} title="Close">
        <X size={14} />
      </button>
    </div>
  )
}

export default function TitleBar() {
  const [now, setNow] = useState(new Date())
  const openPalette = useUi((s) => s.openPalette)

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  return (
    <header
      className={`drag-region relative z-30 flex h-10 shrink-0 items-center border-b border-line bg-void/60 pr-0 ${isMac ? 'pl-[86px]' : 'pl-3'}`}
    >
      <div className="flex items-center gap-2 text-[11px]">
        <span className="flex items-center gap-1.5 rounded border border-line/80 bg-white/[0.03] px-2 py-[3px] text-ink-dim">
          <span className="h-1.5 w-1.5 rounded-full bg-teal/80" />
          LOCAL PLANT
        </span>
        <ChevronRight size={12} className="text-ink-mute/60" />
        <span className="text-ink-dim">Maintenance Management</span>
      </div>

      <button
        onClick={() => openPalette(null)}
        data-testid="search-open"
        className="no-drag ml-4 flex h-6 w-[248px] items-center gap-2 rounded border border-line/70 bg-void/40 px-2 text-ink-mute transition-colors hover:border-line-strong hover:text-ink-dim"
        title="Search maintenance guides (Ctrl+K)"
      >
        <Search size={12} />
        <span className="text-[11px]">Search machines and jobs…</span>
        <span className="num ml-auto rounded border border-line/80 px-1 text-[9px]">Ctrl K</span>
      </button>

      <div className="ml-auto flex items-center gap-3">
        <span className="num text-[11px] text-ink-mute">{now.toLocaleTimeString('en-GB')}</span>
        {!isMac && <WindowControls />}
      </div>
    </header>
  )
}
