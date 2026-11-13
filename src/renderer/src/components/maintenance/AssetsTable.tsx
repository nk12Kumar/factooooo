import type { AssetRow } from '@shared/types'
import { PRIORITY_COLOR, fmtDate, fmtNum } from '@/lib/format'

const STATE_TONE: Record<AssetRow['state'], string> = {
  overdue: 'text-danger',
  'due-soon': 'text-amber',
  ok: 'text-teal',
  unscheduled: 'text-ink-mute'
}

/** Asset register. A real table element so screen readers and keyboard users get row/column semantics. */
export default function AssetsTable({ assets }: { assets: AssetRow[] }) {
  return (
    <div className="panel mt-4 overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Asset register with maintenance status</caption>
        <thead>
          <tr className="border-b border-line/70 bg-void/30">
            {['Asset', 'Description', 'Line', 'Criticality', 'Plans', 'Next due', 'Status'].map((h) => (
              <th
                key={h}
                scope="col"
                className="px-4 py-2 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-ink-mute"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {assets.map((a) => (
            <tr
              key={a.id}
              data-testid="asset-row"
              className="border-b border-line/50 last:border-b-0 hover:bg-white/[0.018]"
            >
              <td className="num px-4 py-2.5 text-[11.5px] font-semibold tracking-wide text-teal/90">{a.tag}</td>
              <td className="px-4 py-2.5">
                <div className="truncate text-[12px] text-ink">{a.name}</div>
                <div className="num mt-[1px] truncate text-[9.5px] text-ink-mute">
                  {fmtNum(a.runtimeHours)} h{a.cycleCount > 0 ? ` · ${fmtNum(a.cycleCount)} cyc` : ''}
                </div>
              </td>
              <td className="truncate px-4 py-2.5 text-[11px] text-ink-dim">{a.line}</td>
              <td className="px-4 py-2.5">
                <span className="flex items-center gap-1.5 text-[11px] text-ink-dim">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${PRIORITY_COLOR[a.criticality] ?? 'bg-ink-mute'}`}
                    aria-hidden="true"
                  />
                  {a.criticality}
                </span>
              </td>
              <td className="num px-4 py-2.5 text-[11px] text-ink-dim">{a.planCount}</td>
              <td className="num px-4 py-2.5 text-[11px] text-ink-dim">{fmtDate(a.nextDue)}</td>
              <td className={`num px-4 py-2.5 text-[10.5px] uppercase tracking-wide ${STATE_TONE[a.state]}`}>
                {a.state === 'due-soon' ? 'due soon' : a.state}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
