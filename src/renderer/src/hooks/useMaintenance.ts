import { useCallback, useEffect, useState } from 'react'
import type { AssetRow, HistoryRow, MaintenanceSummary, ScheduleRow } from '@shared/types'

/**
 * Turn a rejected IPC call into a sentence a technician can act on. The main process validates
 * strictly and throws; letting that rejection escape is how "Defer" appears to do nothing at all.
 */
function readableError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  const msg = raw.replace(/^Error invoking remote method '[^']+':\s*/, '')
  if (/days must be/.test(msg)) return 'Enter a number of days between 1 and 365.'
  if (/reason/i.test(msg)) return 'A reason is required — say why the job moved.'
  if (/cannot go backwards/i.test(msg)) return msg
  if (/hours must|cycles must/i.test(msg)) return 'Readings must be whole numbers and cannot be negative.'
  return msg
}

/**
 * Data access for the maintenance workspace.
 *
 * Kept out of the page component so the layout and the data lifecycle can be reasoned about — and
 * tested — separately. Every mutation refetches: the schedule is derived server-side, so guessing
 * the next state in the renderer would let the UI and the database drift apart.
 */
export function useMaintenance() {
  const [summary, setSummary] = useState<MaintenanceSummary | null>(null)
  const [schedule, setSchedule] = useState<ScheduleRow[]>([])
  const [assets, setAssets] = useState<AssetRow[]>([])
  const [history, setHistory] = useState<HistoryRow[]>([])
  const [today, setToday] = useState<ScheduleRow[]>([])
  const [horizon, setHorizon] = useState(7)
  const [loading, setLoading] = useState(true)
  const [busyPlan, setBusyPlan] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    async (nextHorizon = horizon) => {
      try {
        const [s, sc, a, h, t] = await Promise.all([
          window.factooooo.maintenance.summary(),
          window.factooooo.maintenance.schedule(),
          window.factooooo.maintenance.assets(),
          window.factooooo.maintenance.history(60),
          window.factooooo.maintenance.today(nextHorizon)
        ])
        setSummary(s)
        setSchedule(sc)
        setAssets(a)
        setHistory(h)
        setToday(t)
        setError(null)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setLoading(false)
      }
    },
    [horizon]
  )

  useEffect(() => {
    void load()
  }, [load])

  const setHorizonAndLoad = useCallback(
    async (days: number) => {
      setHorizon(days)
      setLoading(true)
      await load(days)
    },
    [load]
  )

  const complete = useCallback(
    async (planId: number) => {
      setBusyPlan(planId)
      try {
        const res = await window.factooooo.maintenance.complete(planId)
        if (!res.ok) setError(res.error ?? 'Could not complete this job')
        await load()
        return res
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
        return null
      } finally {
        setBusyPlan(null)
      }
    },
    [load]
  )

  const reset = useCallback(async () => {
    setLoading(true)
    await window.factooooo.maintenance.resetDemo()
    await load()
  }, [load])

  /** Defer/skip/meter all change the schedule, so everything is refetched rather than patched. */
  const defer = useCallback(
    async (planId: number, days: number, reason: string) => {
      try {
        const res = await window.factooooo.maintenance.defer(planId, days, reason)
        await load()
        if (!res.ok) setError(res.error ?? 'Could not defer this job')
        return res.ok
      } catch (err) {
        await load()
        setError(readableError(err))
        return false
      }
    },
    [load]
  )

  const skip = useCallback(
    async (planId: number, reason: string) => {
      try {
        const res = await window.factooooo.maintenance.skip(planId, reason)
        await load()
        if (!res.ok) setError(res.error ?? 'Could not record the skip')
        return res.ok
      } catch (err) {
        await load()
        setError(readableError(err))
        return false
      }
    },
    [load]
  )

  const recordMeter = useCallback(
    async (assetId: number, hours: number | null, cycles: number | null) => {
      try {
        const res = await window.factooooo.maintenance.meter(assetId, hours, cycles)
        await load()
        if (!res.ok) setError(res.error ?? 'Could not save the reading')
        return res.ok
      } catch (err) {
        await load()
        setError(readableError(err))
        return false
      }
    },
    [load]
  )

  return {
    summary,
    schedule,
    assets,
    history,
    today,
    horizon,
    setHorizon: setHorizonAndLoad,
    loading,
    busyPlan,
    error,
    complete,
    defer,
    skip,
    recordMeter,
    reset,
    reload: load
  }
}
