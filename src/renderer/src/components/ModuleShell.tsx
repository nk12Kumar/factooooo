import { CheckCircle2, Circle } from 'lucide-react'
import type { ModuleDef } from '@/lib/modules'

export default function ModuleShell({ module: m }: { module: ModuleDef }) {
  const Icon = m.icon

  return (
    <div className="mx-auto max-w-[1180px] px-7 py-7">
      <div className="flex items-start gap-4">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-line bg-elevated">
          <Icon size={19} strokeWidth={1.7} className="text-teal/80" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h1 className="text-[19px] font-semibold tracking-tight text-ink">{m.title}</h1>
            <span className="num rounded border border-amber/30 bg-amber/10 px-1.5 py-[2px] text-[9.5px] font-semibold tracking-wider text-amber">
              STAGE {m.stage}
            </span>
          </div>
          <p className="mt-1 max-w-[720px] text-[12.5px] leading-relaxed text-ink-dim">{m.summary}</p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="panel p-5">
          <div className="eyebrow">Planned capabilities</div>
          <ul className="mt-3.5 space-y-3">
            {m.capabilities.map((c) => (
              <li key={c} className="flex items-start gap-2.5">
                <Circle size={7} className="mt-[6px] shrink-0 fill-ink-mute/40 text-transparent" />
                <span className="text-[12.5px] leading-snug text-ink-dim">{c}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel grid-noise relative overflow-hidden p-5">
          <div className="eyebrow">Implementation status</div>
          <div className="mt-3 flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-full border border-amber/30 bg-amber/10">
              <span className="h-1.5 w-1.5 rounded-full bg-amber" />
            </span>
            <div>
              <div className="text-[13px] font-medium text-ink">Not started</div>
              <div className="text-[11.5px] text-ink-mute">Scheduled for Stage {m.stage}</div>
            </div>
          </div>
          <p className="mt-4 text-[12px] leading-relaxed text-ink-mute">
            This screen is a working route in the application shell. No charts, tables or figures are shown
            here because no data pipeline exists for this module yet — placeholder numbers would misrepresent
            the system.
          </p>
          <div className="mt-4 space-y-1.5 border-t border-line pt-3">
            <Row label="Route registered" value="yes" ok />
            <Row label="Data source" value="none yet" />
            <Row label="Writes to database" value="no" />
          </div>
        </section>
      </div>
    </div>
  )
}

function Row({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <div className="flex items-center justify-between text-[11.5px]">
      <span className="text-ink-mute">{label}</span>
      <span className="flex items-center gap-1.5">
        {ok && <CheckCircle2 size={11} className="text-ok" />}
        <span className="num text-ink-dim">{value}</span>
      </span>
    </div>
  )
}
