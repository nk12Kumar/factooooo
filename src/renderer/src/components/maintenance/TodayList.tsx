import { useEffect, useState } from 'react'
import { CheckCircle2, Clock, Loader2, SkipForward } from 'lucide-react'
import type { ScheduleRow } from '@shared/types'
import { PRIORITY_COLOR, fmtNum, fmtShort, unitLabel } from '@/lib/format'
import { DEFER_REASONS } from '@shared/reasons'
import StateChip from './StateChip'

type Pending =
  | { kind: 'defer'; planId: number }
  | { kind: 'skip'; planId: number }
  | null

/**
 * The shift worklist: what to do *now*, not everything that exists.
 *
 * Every row can be resolved three ways, and each one is recorded rather than implied: complete
 * (writes history), defer (moves the date, with a reason) or skip (records that it was not done and
 * leaves it overdue). Skipping never resolves a job silently — that is how a maintenance log stops
 * being true.
 */
export default function TodayList({
  rows,
  horizon,
  onHorizonChange,
  busyPlan,
  onComplete,
  onDefer,
  onSkip,
  highlightPlan = null
}: {
  rows: ScheduleRow[]
  horizon: number
  onHorizonChange: (days: number) => void
  busyPlan: number | null
  onComplete: (planId: number) => void
  onDefer: (planId: number, days: number, reason: string) => Promise<boolean>
  onSkip: (planId: number, reason: string) => Promise<boolean>
  highlightPlan?: number | null
}) {
  const [pending, setPending] = useState<Pending>(null)
  const [reason, setReason] = useState<string>(DEFER_REASONS[0])
  const [days, setDays] = useState(7)
  const [saving, setSaving] = useState(false)

  // Arriving from the palette should land with the row in view, not at the top of a long list.
  useEffect(() => {
    if (!highlightPlan) return
    document
      .querySelector(`[data-today-plan="${highlightPlan}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [highlightPlan])

  const open = (next: Pending) => {
    setPending(next)
    setReason(DEFER_REASONS[0])
    setDays(7)
  }

  const commit = async () => {
    if (!pending) return
    setSaving(true)
    const ok =
      pending.kind === 'defer'
        ? await onDefer(pending.planId, days, reason)
        : await onSkip(pending.planId, reason)
    setSaving(false)
    if (ok) setPending(null)
  }

  if (rows.length === 0) {
    return (
      <div className="panel mt-4 flex flex-col items-center gap-2 py-14 text-ink-mute">
        <CheckCircle2 size={20} className="text-ok/70" aria-hidden="true" />
        <span className="text-[13px]">Nothing due. The shift is clear.</span>
        <span className="text-[11px] text-ink-mute/70">Adjust the horizon if you want to look further ahead.</span>
      </div>
    )
  }

  return (
    <div className="mt-4">
      <div className="mb-2.5 flex items-center gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-[0.13em] text-ink-mute">Horizon</span>
        {[0, 7, 14, 30].map((h) => (
          <button
            key={h}
            onClick={() => onHorizonChange(h)}
            aria-pressed={horizon === h}
            className={[
              'rounded border px-2 py-1 text-[10.5px] transition-colors',
              horizon === h
                ? 'border-line-strong bg-elevated text-ink'
                : 'border-transparent text-ink-mute hover:text-ink-dim'
            ].join(' ')}
          >
            {h === 0 ? 'Overdue only' : `${h} days`}
          </button>
        ))}
        <span className="num ml-auto text-[10.5px] text-ink-mute">{rows.length} jobs</span>
      </div>

      <ul className="panel m-0 list-none overflow-hidden p-0" data-testid="today-list">
        {rows.map((row) => {
          const isPending = pending?.planId === row.planId
          const bar = row.state === 'overdue' ? 'bg-danger' : row.state === 'due-soon' ? 'bg-amber' : 'bg-line-strong'

          return (
            <li
              key={row.planId}
              data-today-plan={row.planId}
              data-today-trigger={row.trigger}
              className={`border-b border-line/60 last:border-b-0 ${
                highlightPlan === row.planId ? 'bg-teal/[0.06] ring-1 ring-inset ring-teal/40' : ''
              }`}
            >
              <div className="grid grid-cols-[3px_1fr_auto] items-center gap-3 px-3 py-2.5 hover:bg-white/[0.018]">
                <span className={`h-10 w-[3px] rounded-full ${bar}`} aria-hidden="true" />

                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${PRIORITY_COLOR[row.priority] ?? 'bg-ink-mute'}`}
                      aria-hidden="true"
                    />
                    <span className="num shrink-0 text-[11px] font-semibold tracking-wide text-teal/90">
                      {row.assetTag}
                    </span>
                    <span className="truncate text-[11px] text-ink-mute">{row.assetName}</span>
                    <StateChip row={row} />
                  </div>
                  <div className="mt-[3px] truncate text-[12.5px] text-ink">{row.title}</div>
                  <div className="num mt-[3px] text-[10px] text-ink-mute/80">
                    {row.trigger === 'meter'
                      ? `${fmtNum(Math.round(row.meterCurrent ?? 0))} ${unitLabel(row.meterUnit)} · every ${fmtNum(row.meterInterval ?? 0)}`
                      : `${fmtShort(row.nextDue)} · every ${row.intervalDays} d`}{' '}
                    · {row.estHours} h · {row.assignedTo}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    onClick={() => onComplete(row.planId)}
                    disabled={busyPlan === row.planId}
                    data-testid="today-done"
                    className="flex items-center gap-1.5 rounded border border-teal/30 bg-teal/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-teal transition-colors hover:border-teal/50 hover:bg-teal/15 disabled:opacity-50"
                  >
                    {busyPlan === row.planId ? <Loader2 size={11} className="animate-spin" /> : <CheckCircle2 size={11} />}
                    Done
                  </button>
                  <button
                    onClick={() => open({ kind: 'defer', planId: row.planId })}
                    disabled={row.trigger === 'meter'}
                    title={
                      row.trigger === 'meter'
                        ? 'Usage-based plan: its trigger is the machine counter, so it is rescheduled by a reading, not a date'
                        : 'Push the due date out and record why'
                    }
                    data-testid="today-defer"
                    className="flex items-center gap-1.5 rounded border border-line bg-elevated px-2.5 py-1.5 text-[11px] text-ink-dim transition-colors hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-line disabled:hover:text-ink-dim"
                  >
                    <Clock size={11} />
                    Defer
                  </button>
                  <button
                    onClick={() => open({ kind: 'skip', planId: row.planId })}
                    data-testid="today-skip"
                    className="flex items-center gap-1.5 rounded border border-transparent px-2 py-1.5 text-[11px] text-ink-mute transition-colors hover:border-line hover:text-ink-dim"
                  >
                    <SkipForward size={11} />
                    Skip
                  </button>
                </div>
              </div>

              {isPending && (
                <div className="border-t border-line/60 bg-void/40 px-4 py-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="min-w-[220px] flex-1">
                      <span className="eyebrow block pb-1">Reason (required)</span>
                      <select
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        data-testid="today-reason"
                        className="w-full rounded border border-line bg-elevated px-2 py-1.5 text-[11.5px] text-ink focus:outline-none"
                      >
                        {DEFER_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </label>

                    {pending?.kind === 'defer' && (
                      <label className="w-[110px]">
                        <span className="eyebrow block pb-1">Days</span>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={days}
                          onChange={(e) => setDays(Number(e.target.value))}
                          data-testid="today-days"
                          className="num w-full rounded border border-line bg-elevated px-2 py-1.5 text-[11.5px] text-ink focus:outline-none"
                        />
                      </label>
                    )}

                    <button
                      onClick={commit}
                      disabled={saving}
                      data-testid="today-confirm"
                      className="rounded border border-teal/30 bg-teal/[0.08] px-3 py-1.5 text-[11.5px] font-medium text-teal hover:bg-teal/15 disabled:opacity-50"
                    >
                      {saving ? 'Saving…' : pending?.kind === 'defer' ? 'Defer job' : 'Record skip'}
                    </button>
                    <button
                      onClick={() => setPending(null)}
                      className="rounded border border-line px-3 py-1.5 text-[11.5px] text-ink-mute hover:text-ink-dim"
                    >
                      Cancel
                    </button>

                    <p className="ml-auto max-w-[320px] text-[10.5px] leading-snug text-ink-mute/80">
                      {pending?.kind === 'defer'
                        ? 'Moves the due date and records who moved it and why. Usage-based plans cannot be deferred.'
                        : 'Records that the job was not done. It stays overdue — nothing is hidden.'}
                    </p>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
