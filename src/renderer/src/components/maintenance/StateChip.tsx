import type { ScheduleRow } from '@shared/types'
import { fmtNum, relative, unitLabel } from '@/lib/format'

/**
 * Due-state badge. Usage-based plans count in their own units, calendar plans in days — showing
 * "12 days late" for a plan that is 2,000 cycles overdue would be a lie about the wrong quantity.
 */
export default function StateChip({ row }: { row: ScheduleRow }) {
  const label =
    row.trigger === 'meter' && row.meterRemaining !== null
      ? row.meterRemaining <= 0
        ? `${fmtNum(Math.abs(Math.round(row.meterRemaining)))} ${unitLabel(row.meterUnit)} OVER`
        : `${fmtNum(Math.round(row.meterRemaining))} ${unitLabel(row.meterUnit)} LEFT`
      : relative(row.daysUntil).toUpperCase()

  if (row.state === 'overdue') {
    return (
      <span className="num rounded border border-danger/30 bg-danger/10 px-1.5 py-[2px] text-[9.5px] font-semibold tracking-wide text-danger">
        {label}
      </span>
    )
  }
  if (row.state === 'due-soon') {
    return (
      <span className="num rounded border border-amber/30 bg-amber/10 px-1.5 py-[2px] text-[9.5px] font-semibold tracking-wide text-amber">
        {label}
      </span>
    )
  }
  return (
    <span className="num rounded border border-line bg-white/[0.02] px-1.5 py-[2px] text-[9.5px] font-medium tracking-wide text-ink-mute">
      {label}
    </span>
  )
}
