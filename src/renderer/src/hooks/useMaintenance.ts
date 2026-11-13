import { useCallback, useEffect, useState } from 'react'
import type { AssetRow, HistoryRow, MaintenanceSummary, ScheduleRow } from '@shared/types'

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
  const [loading, setLoading] = useState(true)
  const [busyPlan, setBusyPlan] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [s, sc, a, h] = await Promise.all([
        window.factooooo.maintenance.summary(),
        window.factooooo.maintenance.schedule(),
        window.factooooo.maintenance.assets(),
        window.factooooo.maintenance.history(60)
      ])
      setSummary(s)
      setSchedule(sc)
      setAssets(a)
      setHistory(h)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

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

  return { summary, schedule, assets, history, loading, busyPlan, error, complete, reset, reload: load }
}
