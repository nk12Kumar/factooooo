import { CheckCircle2, Database, RefreshCw, TriangleAlert, CircleDashed, Plug } from 'lucide-react'
import type { SystemInfo } from '@shared/types'
import { MODULES } from '@/lib/modules'

interface Props {
  info: SystemInfo | null
  loading: boolean
  onReprobe: () => void
}

export default function Overview({ info, loading, onReprobe }: Props) {
  const sqlite = info?.storage.sqlite

  return (
    <div className="mx-auto max-w-[1240px] px-7 py-6">
      {/* Header */}
      <div className="flex items-end justify-between gap-6">
        <div>
          <h1 className="text-[21px] font-semibold tracking-tight text-ink">Factory Overview</h1>
          <p className="mt-1 max-w-[660px] text-[12.5px] leading-relaxed text-ink-dim">
            Foundation build. The application shell, database engine and packaging pipeline are in place;
            production KPIs arrive in Stage 1 with the simulated data source.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="flex items-center gap-1.5 rounded border border-teal/25 bg-teal/[0.07] px-2.5 py-1.5 text-[10.5px] font-medium text-teal">
            <span className="h-1.5 w-1.5 rounded-full bg-teal" />
            SIMULATED DATA MODE
          </span>
          <button
            onClick={onReprobe}
            disabled={loading}
            className="flex items-center gap-1.5 rounded border border-line bg-elevated px-2.5 py-1.5 text-[11px] text-ink-dim transition-colors hover:border-line-strong hover:text-ink disabled:opacity-50"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            Re-run checks
          </button>
        </div>
      </div>

      {/* KPI ribbon — deliberately empty proofs, no invented numbers */}
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Overall equipment effectiveness', unit: '%' },
          { label: 'Availability', unit: '%' },
          { label: 'Throughput', unit: 'units/h' },
          { label: 'Active alarms', unit: 'count' }
        ].map((k) => (
          <div key={k.label} className="panel panel-hover px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10.5px] font-medium uppercase tracking-[0.11em] text-ink-mute">{k.label}</div>
              <span className="h-1 w-1 shrink-0 rounded-full bg-ink-mute/40" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="num text-[24px] font-medium leading-none text-ink-dim/40">—</span>
              <span className="num text-[10.5px] text-ink-mute/50">{k.unit}</span>
            </div>
            <svg className="mt-3 h-7 w-full" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden>
              <line x1="0" y1="14" x2="100" y2="14" stroke="#222e36" strokeWidth="1" strokeDasharray="2.5 3.5" />
            </svg>
            <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-ink-mute/70">
              <CircleDashed size={9} />
              awaiting Stage 1 data pipeline
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        {/* System check — real, measured values */}
        <section className="panel p-5">
          <div className="flex items-center justify-between">
            <div className="eyebrow">System check · live values</div>
            <span className="num text-[10px] text-ink-mute">read at boot</span>
          </div>

          <div className="mt-4 space-y-2.5">
            <Check label="Application shell (Electron)" value={info ? `${info.runtime.electron}` : '…'} ok={!!info} />
            <Check label="Node runtime" value={info ? `${info.runtime.node}` : '…'} ok={!!info} />
            <Check label="Chromium" value={info ? info.runtime.chrome : '…'} ok={!!info} />
            <Check
              label="IPC bridge (main ⇄ renderer)"
              value={info ? 'responding' : 'pending'}
              ok={!!info}
            />
            <Check
              label="SQLite engine"
              value={sqlite?.available ? `${sqlite.engine} ${sqlite.version}` : sqlite?.error ? 'failed' : 'probing'}
              ok={!!sqlite?.available}
              bad={!sqlite?.available}
            />
            <Check
              label="Database write + read test"
              value={sqlite?.available ? (sqlite.testTable ?? 'ok') : 'not run'}
              ok={!!sqlite?.available}
              bad={!sqlite?.available}
            />
          </div>

          {sqlite?.dbFile && (
            <div className="mt-4 rounded border border-line bg-void/50 px-3 py-2">
              <div className="eyebrow">Database file</div>
              <div className="num mt-1 break-all text-[10.5px] leading-relaxed text-ink-dim">{sqlite.dbFile}</div>
            </div>
          )}

          {sqlite && !sqlite.available && (
            <div className="mt-4 flex items-start gap-2 rounded border border-danger/30 bg-danger/[0.08] px-3 py-2.5">
              <TriangleAlert size={13} className="mt-[1px] shrink-0 text-danger" />
              <div className="text-[11.5px] leading-relaxed text-danger/90">
                SQLite probe failed: {sqlite.error}
              </div>
            </div>
          )}
        </section>

        {/* Data sources */}
        <section className="panel p-5">
          <div className="eyebrow">Data sources</div>
          <p className="mt-2 text-[11.5px] leading-relaxed text-ink-mute">
            Every reading Factooooo stores carries a provenance tag, so simulated and real values can never be
            confused in the UI or in exported reports.
          </p>

          <div className="mt-3.5 space-y-1.5">
            {info?.connectivity.drivers.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded border border-line/70 bg-void/30 px-2.5 py-2"
              >
                <div className="flex items-center gap-2">
                  <Plug size={12} className={d.state === 'active' ? 'text-teal' : 'text-ink-mute'} />
                  <span className="text-[12px] text-ink-dim">{d.label}</span>
                </div>
                {d.state === 'active' ? (
                  <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-teal">
                    <span className="h-1.5 w-1.5 rounded-full bg-teal" />
                    ACTIVE
                  </span>
                ) : (
                  <span className="text-[10px] font-medium tracking-wider text-ink-mute/80">PLANNED</span>
                )}
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-start gap-2 rounded border border-amber/25 bg-amber/[0.06] px-3 py-2.5">
            <TriangleAlert size={13} className="mt-[1px] shrink-0 text-amber" />
            <p className="text-[11.5px] leading-relaxed text-amber/90">
              No plant hardware is connected. Nothing on this screen is measured from a real machine.
            </p>
          </div>
        </section>
      </div>

      {/* Roadmap */}
      <section className="panel mt-4 overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <div className="eyebrow">Module roadmap</div>
          <div className="flex items-center gap-3 text-[10px] text-ink-mute">
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-teal" /> shell ready
            </span>
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-ink-mute/50" /> not started
            </span>
          </div>
        </div>
        <div className="grid grid-cols-1 divide-y divide-line/60 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
          {MODULES.map((m) => {
            const Icon = m.icon
            const ready = m.id === 'overview' || m.id === 'scada'
            return (
              <div
                key={m.id}
                className="flex items-center gap-2.5 border-line/60 px-4 py-2.5 [&:not(:last-child)]:border-b sm:[&:nth-child(odd)]:border-r lg:[&:nth-child(3n+1)]:border-r lg:[&:nth-child(3n+2)]:border-r"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${ready ? 'bg-teal' : 'bg-ink-mute/35'}`}
                />
                <Icon size={13} className="shrink-0 text-ink-mute" />
                <span className="truncate text-[11.5px] text-ink-dim">{m.short}</span>
                <span className="num ml-auto shrink-0 text-[9.5px] text-ink-mute/70">
                  {m.id === 'overview' ? 'stage 1 · next' : `stage ${m.stage}`}
                </span>
              </div>
            )
          })}
        </div>
      </section>

      <div className="mt-4 flex items-center gap-2 pb-2 text-[10.5px] text-ink-mute/70">
        <Database size={11} />
        <span>
          Build {info?.app.version ?? '0.1.0'} · {info?.app.stage ?? 'Stage 0'} · booted{' '}
          {info ? new Date(info.app.bootedAt).toLocaleTimeString('en-GB') : '—'}
        </span>
      </div>
    </div>
  )
}

function Check({
  label,
  value,
  ok,
  bad
}: {
  label: string
  value: string
  ok?: boolean
  bad?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded border border-line/60 bg-void/25 px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-2">
        {bad ? (
          <TriangleAlert size={12} className="shrink-0 text-danger" />
        ) : ok ? (
          <CheckCircle2 size={12} className="shrink-0 text-ok" />
        ) : (
          <CircleDashed size={12} className="shrink-0 text-ink-mute" />
        )}
        <span className="truncate text-[11.5px] text-ink-dim">{label}</span>
      </div>
      <span className={`num shrink-0 text-[10.5px] ${bad ? 'text-danger' : 'text-ink-mute'}`}>{value}</span>
    </div>
  )
}
