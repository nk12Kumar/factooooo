import { useEffect, useState } from 'react'
import type { AssetRow } from '@shared/types'
import { PRIORITY_COLOR, fmtDate, fmtNum } from '@/lib/format'

const STATE_TONE: Record<AssetRow['state'], string> = {
  overdue: 'text-danger',
  'due-soon': 'text-amber',
  ok: 'text-teal',
  unscheduled: 'text-ink-mute'
}

/**
 * Asset register, with counter readings captured inline.
 *
 * Readings are the input that makes usage-based plans work without a PLC, so they are edited in
 * place rather than buried in a settings screen. The main process rejects a reading lower than the
 * current value — a counter does not go backwards, and accepting one would silently corrupt every
 * usage-based plan on that asset.
 */
export default function AssetsTable({
  assets,
  onRecordMeter,
  focusId = null
}: {
  assets: AssetRow[]
  onRecordMeter: (assetId: number, hours: number | null, cycles: number | null) => Promise<boolean>
  focusId?: number | null
}) {
  const [editing, setEditing] = useState<number | null>(null)
  const [hours, setHours] = useState('')
  const [cycles, setCycles] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Arriving from the palette should land with the asset in view.
  useEffect(() => {
    if (!focusId) return
    document.querySelector(`[data-asset-id="${focusId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focusId])

  const start = (a: AssetRow) => {
    setEditing(a.id)
    setHours(String(a.runtimeHours))
    setCycles(String(a.cycleCount))
    setError(null)
  }

  const save = async (a: AssetRow) => {
    const hoursValue = hours.trim()
    const cyclesValue = cycles.trim()
    if (hoursValue === '' && cyclesValue === '') {
      setError('Enter at least one reading — hours or cycles.')
      return
    }
    setSaving(true)
    const ok = await onRecordMeter(a.id, hoursValue === '' ? null : Number(hoursValue), cyclesValue === '' ? null : Number(cyclesValue))
    setSaving(false)
    if (ok) setEditing(null)
    else setError('Reading not saved — a meter cannot go backwards. Check the values.')
  }

  return (
    <div className="panel mt-4 overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Asset register with maintenance status and meter readings</caption>
        <thead>
          <tr className="border-b border-line/70 bg-void/30">
            {['Asset', 'Description', 'Line', 'Criticality', 'Plans', 'Next due', 'Status', ''].map((h, i) => (
              <th
                key={h || `col-${i}`}
                scope="col"
                className="px-4 py-2 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-ink-mute"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {assets.map((a) => {
            const isEditing = editing === a.id
            return (
              <>
                <tr
                  key={a.id}
                  data-testid="asset-row"
                  data-asset-id={a.id}
                  className={`border-b border-line/50 last:border-b-0 hover:bg-white/[0.018] ${
                    focusId === a.id ? 'bg-teal/[0.06] ring-1 ring-inset ring-teal/40' : ''
                  }`}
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
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => start(a)}
                      data-testid="meter-edit"
                      className="rounded border border-line bg-elevated px-2 py-1 text-[10.5px] text-ink-dim transition-colors hover:border-line-strong hover:text-ink"
                      title="Record a counter reading for this asset"
                    >
                      Reading
                    </button>
                  </td>
                </tr>

                {isEditing && (
                  <tr key={`${a.id}-edit`} className="border-b border-line/50 bg-void/40">
                    <td colSpan={8} className="px-4 py-3">
                      <div className="flex flex-wrap items-end gap-3">
                        <label className="w-[130px]">
                          <span className="eyebrow block pb-1">Runtime hours</span>
                          <input
                            type="number"
                            min={0}
                            value={hours}
                            onChange={(e) => setHours(e.target.value)}
                            data-testid="meter-hours"
                            className="num w-full rounded border border-line bg-elevated px-2 py-1.5 text-[11.5px] text-ink focus:outline-none"
                          />
                        </label>
                        <label className="w-[130px]">
                          <span className="eyebrow block pb-1">Cycles</span>
                          <input
                            type="number"
                            min={0}
                            value={cycles}
                            onChange={(e) => setCycles(e.target.value)}
                            data-testid="meter-cycles"
                            className="num w-full rounded border border-line bg-elevated px-2 py-1.5 text-[11.5px] text-ink focus:outline-none"
                          />
                        </label>
                        <button
                          onClick={() => save(a)}
                          disabled={saving}
                          data-testid="meter-save"
                          className="rounded border border-teal/30 bg-teal/[0.08] px-3 py-1.5 text-[11.5px] font-medium text-teal hover:bg-teal/15 disabled:opacity-50"
                        >
                          {saving ? 'Saving…' : 'Save reading'}
                        </button>
                        <button
                          onClick={() => setEditing(null)}
                          className="rounded border border-line px-3 py-1.5 text-[11.5px] text-ink-mute hover:text-ink-dim"
                        >
                          Cancel
                        </button>
                        <p className="max-w-[360px] text-[10.5px] leading-snug text-ink-mute/80">
                          Readings only move forward. Saving recalculates every usage-based plan on this asset
                          and is written to the event log.
                        </p>
                      </div>
                      {error && <p className="mt-2 text-[11px] text-danger">{error}</p>}
                    </td>
                  </tr>
                )}
              </>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
