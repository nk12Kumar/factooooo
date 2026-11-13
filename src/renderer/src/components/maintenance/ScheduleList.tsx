import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Loader2 } from 'lucide-react'
import type { ScheduleRow } from '@shared/types'
import { PRIORITY_COLOR, fmtNum, fmtShort, unitLabel } from '@/lib/format'
import StateChip from './StateChip'

/** How many rows render at once. Keeps the DOM small on large plants without hiding anything. */
const PAGE = 80

function SectionHeader({ title, count, tone }: { title: string; count: number; tone?: 'danger' | 'amber' }) {
  const color = tone === 'danger' ? 'text-danger' : tone === 'amber' ? 'text-amber' : 'text-ink-mute'
  return (
    <div className="flex items-center gap-2 border-b border-line/70 bg-void/30 px-3 py-2">
      <h3 className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${color}`}>{title}</h3>
      <span className="num rounded bg-white/[0.04] px-1.5 text-[9.5px] text-ink-mute">{count}</span>
    </div>
  )
}

function Row({ row, busy, onComplete }: { row: ScheduleRow; busy: boolean; onComplete: (id: number) => void }) {
  const bar = row.state === 'overdue' ? 'bg-danger' : row.state === 'due-soon' ? 'bg-amber' : 'bg-line-strong'

  return (
    <li
      data-plan-id={row.planId}
      data-state={row.state}
      data-trigger={row.trigger}
      data-asset={row.assetTag}
      className="grid grid-cols-[3px_86px_1fr_auto] items-center gap-3 border-b border-line/60 px-3 py-2.5 transition-colors last:border-b-0 hover:bg-white/[0.018]"
    >
      <span className={`h-9 w-[3px] rounded-full ${bar}`} aria-hidden="true" />

      {row.trigger === 'meter' ? (
        <div className="min-w-0">
          <div className="num text-[11px] leading-tight text-ink">{fmtNum(Math.round(row.meterCurrent ?? 0))}</div>
          <div className="num mt-[1px] text-[9px] uppercase tracking-wide text-ink-mute">
            {unitLabel(row.meterUnit)} run
          </div>
          <div
            className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-line"
            role="img"
            aria-label={`${Math.round((row.meterPct ?? 0) * 100)} percent of the interval remaining`}
          >
            <div
              className={`h-full rounded-full ${
                row.state === 'overdue' ? 'bg-danger' : row.state === 'due-soon' ? 'bg-amber' : 'bg-teal/70'
              }`}
              style={{ width: `${Math.max(3, Math.round((row.meterPct ?? 0) * 100))}%` }}
            />
          </div>
        </div>
      ) : (
        <div className="min-w-0">
          <div className="num text-[12px] font-medium text-ink">{fmtShort(row.nextDue)}</div>
          <div className="mt-[2px] flex items-center gap-1">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${PRIORITY_COLOR[row.priority] ?? 'bg-ink-mute'}`}
              aria-hidden="true"
            />
            <span className="num truncate text-[9.5px] uppercase tracking-wide text-ink-mute">{row.priority}</span>
          </div>
        </div>
      )}

      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <span
            className={`h-1.5 w-1.5 shrink-0 translate-y-[-1px] rounded-full ${PRIORITY_COLOR[row.priority] ?? 'bg-ink-mute'}`}
            aria-hidden="true"
          />
          <span className="num shrink-0 text-[10.5px] font-semibold tracking-wide text-teal/90">{row.assetTag}</span>
          <span className="truncate text-[11px] text-ink-mute">{row.assetName}</span>
        </div>
        <div className="mt-[3px] flex items-center gap-2">
          <span className="truncate text-[12.5px] text-ink">{row.title}</span>
          <StateChip row={row} />
        </div>
        <div className="num mt-[3px] truncate text-[10px] text-ink-mute/80">
          {row.taskCode} ·{' '}
          {row.trigger === 'meter'
            ? `every ${fmtNum(row.meterInterval ?? 0)} ${unitLabel(row.meterUnit)}`
            : `every ${row.intervalDays} d`}{' '}
          · {row.estHours} h · {row.assignedTo}
          {row.notes ? ` · ${row.notes}` : ''}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          onClick={() => onComplete(row.planId)}
          disabled={busy}
          className="flex items-center gap-1.5 rounded border border-teal/30 bg-teal/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-teal transition-colors hover:border-teal/50 hover:bg-teal/15 disabled:opacity-50"
          aria-label={`Record ${row.title} on ${row.assetTag} as completed today`}
        >
          {busy ? <Loader2 size={11} className="animate-spin" /> : <CheckCircle2 size={11} />}
          Complete
        </button>
      </div>
    </li>
  )
}

export default function ScheduleList({
  rows,
  busyPlan,
  onComplete
}: {
  rows: ScheduleRow[]
  busyPlan: number | null
  onComplete: (id: number) => void
}) {
  const [visible, setVisible] = useState(PAGE)

  // Reset the window when the filter or the dataset changes so the user is not left mid-list.
  useEffect(() => {
    setVisible(PAGE)
  }, [rows])

  const shown = useMemo(() => rows.slice(0, visible), [rows, visible])
  const groups = useMemo(
    () => ({
      overdue: shown.filter((r) => r.state === 'overdue'),
      week: shown.filter((r) => r.state === 'due-soon'),
      upcoming: shown.filter((r) => r.state === 'scheduled')
    }),
    [shown]
  )

  if (rows.length === 0) {
    return (
      <div className="panel mt-4 flex flex-col items-center gap-2 py-14 text-ink-mute">
        <CheckCircle2 size={20} className="text-ok/70" aria-hidden="true" />
        <span className="text-[12.5px]">Nothing in this window. The schedule is clear.</span>
      </div>
    )
  }

  const sections: { key: string; title: string; tone?: 'danger' | 'amber'; rows: ScheduleRow[] }[] = [
    { key: 'overdue', title: 'Overdue', tone: 'danger', rows: groups.overdue },
    { key: 'week', title: 'Due this week', tone: 'amber', rows: groups.week },
    { key: 'upcoming', title: 'Upcoming', rows: groups.upcoming }
  ]

  return (
    <div className="panel mt-4 overflow-hidden">
      <ul className="m-0 list-none p-0" data-testid="schedule-list">
        {sections
          .filter((s) => s.rows.length > 0)
          .map((section) => (
            <li key={section.key} className="contents">
              <SectionHeader title={section.title} count={section.rows.length} tone={section.tone} />
              {section.rows.map((row) => (
                <Row key={row.planId} row={row} busy={busyPlan === row.planId} onComplete={onComplete} />
              ))}
            </li>
          ))}
      </ul>

      {rows.length > visible && (
        <button
          onClick={() => setVisible((v) => v + PAGE * 2)}
          className="w-full border-t border-line/70 bg-void/20 px-3 py-2.5 text-[11.5px] text-ink-mute transition-colors hover:bg-white/[0.03] hover:text-ink-dim"
        >
          Show {Math.min(PAGE * 2, rows.length - visible)} more of {rows.length}
        </button>
      )}
    </div>
  )
}
