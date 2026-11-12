import type { SystemInfo } from '@shared/types'

export default function StatusStrip({ info }: { info: SystemInfo | null }) {
  const sqlite = info?.storage.sqlite
  const dbState = !info
    ? 'connecting…'
    : sqlite?.available
      ? `SQLite ${sqlite.version} ready`
      : `SQLite unavailable`

  return (
    <footer className="relative z-20 flex h-7 shrink-0 items-center gap-4 border-t border-line bg-void/70 px-3 text-[10.5px] text-ink-mute">
      <span className="flex items-center gap-1.5">
        <span className={`h-1.5 w-1.5 rounded-full ${sqlite?.available ? 'bg-ok' : 'bg-amber'}`} />
        <span className="num">{dbState}</span>
      </span>
      <span className="h-3 w-px bg-line" />
      <span className="flex items-center gap-1.5">
        <span className="num rounded border border-teal/25 bg-teal/10 px-1.5 py-[1px] text-[9.5px] font-semibold tracking-wider text-teal">
          SIMULATED DATA
        </span>
        <span>no hardware connected</span>
      </span>
      <span className="h-3 w-px bg-line" />
      <span className="num">IPC bridge ok</span>
      <span className="ml-auto flex items-center gap-3">
        {info && <span className="num">Electron {info.runtime.electron} · Node {info.runtime.node}</span>}
        <span className="h-3 w-px bg-line" />
        <span className="num">v{info?.app.version ?? '0.2.0'} · {info?.app.stage ?? 'Planned Maintenance'}</span>
      </span>
    </footer>
  )
}
