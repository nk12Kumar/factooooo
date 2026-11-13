import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardList, Loader2, Wrench } from 'lucide-react'
import type { MachineRecord, Machine, TaskRow } from '@shared/types'

/**
 * The record of one machine.
 *
 * The question this screen answers is the one a supervisor actually asks: "has this press been looked
 * after, when, by whom, and what did it cost us in parts?" Everything on it is derived from the same
 * task rows the Tasks screen lists, so the two cannot disagree.
 */

const shortDate = (iso: string | null): string => {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return `${String(d).padStart(2, '0')} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${String(y).slice(2)}`
}

const statusChip = (task: TaskRow) => {
  if (task.overdue) return 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
  if (task.status === 'completed') return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
  if (task.status === 'in_progress') return 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
  if (task.status === 'delayed') return 'bg-orange-50 text-orange-700 ring-1 ring-orange-200'
  return 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'
}

const statusText = (task: TaskRow): string => {
  if (task.overdue) return 'Overdue'
  return task.status === 'not_started'
    ? 'Not started'
    : task.status === 'in_progress'
      ? 'In progress'
      : task.status === 'completed'
        ? 'Completed'
        : 'Delayed'
}

export default function Machines({ initialMachineId }: { initialMachineId?: number | null }) {
  const [machines, setMachines] = useState<Machine[]>([])
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [selected, setSelected] = useState<number | null>(initialMachineId ?? null)
  const [history, setHistory] = useState<MachineRecord | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const [ms, ts] = await Promise.all([window.factooooo.tasks.machines(), window.factooooo.tasks.list({})])
        setMachines(ms)
        setTasks(ts)
        setSelected((current) => current ?? ms[0]?.id ?? null)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  useEffect(() => {
    if (selected == null) {
      setHistory(null)
      return
    }
    let alive = true
    void window.factooooo.tasks
      .machineHistory(selected)
      .then((h: MachineRecord | null) => {
        if (alive) setHistory(h)
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
    return () => {
      alive = false
    }
  }, [selected])

  // Counts for the list come from the full task list, loaded once, so selecting a machine is instant.
  const perMachine = useMemo(() => {
    const map = new Map<number, { open: number; overdue: number; completed: number; total: number }>()
    for (const m of machines) map.set(m.id, { open: 0, overdue: 0, completed: 0, total: 0 })
    for (const t of tasks) {
      const entry = map.get(t.machineId)
      if (!entry) continue
      entry.total++
      if (t.status === 'completed') entry.completed++
      else entry.open++
      if (t.overdue) entry.overdue++
    }
    return map
  }, [machines, tasks])

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-slate-500">
        <Loader2 className="mr-2 animate-spin" size={16} /> Loading the machine record…
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 gap-4 p-5">
      {/* machine list */}
      <aside className="w-[268px] shrink-0 overflow-y-auto" data-testid="machine-list">
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Machines</h2>
        <ul className="space-y-1.5">
          {machines.map((m) => {
            const counts = perMachine.get(m.id) ?? { open: 0, overdue: 0, completed: 0, total: 0 }
            const active = m.id === selected
            return (
              <li key={m.id}>
                <button
                  onClick={() => setSelected(m.id)}
                  data-testid={`machine-${m.code}`}
                  className={`w-full rounded-lg border px-3 py-2 text-left transition ${
                    active
                      ? 'border-sky-300 bg-sky-50/70 ring-1 ring-sky-200'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="num text-[12.5px] font-semibold text-slate-900">{m.code}</span>
                    {counts.overdue > 0 && (
                      <span className="num rounded bg-rose-50 px-1.5 text-[10px] font-semibold text-rose-700 ring-1 ring-rose-200">
                        {counts.overdue} late
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[11.5px] text-slate-600">{m.name}</div>
                  <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-500">
                    <span className="truncate">{m.line}</span>
                    <span className="num ml-auto shrink-0">
                      {counts.completed}/{counts.total} done
                    </span>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      </aside>

      {/* the record */}
      <section className="min-w-0 flex-1 overflow-y-auto">
        {error && (
          <div role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-[12px] text-red-700">
            {error}
          </div>
        )}
        {!history && !error && <p className="text-[12.5px] text-slate-500">Choose a machine to see its record.</p>}

        {history && (
          <div className="space-y-4">
            <header className="rounded-lg border border-slate-200 bg-white p-4" data-testid="machine-header">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="num text-[18px] font-bold leading-none text-slate-900">{history.machine.code}</div>
                  <h1 className="mt-1 text-[14px] font-semibold text-slate-800">{history.machine.name}</h1>
                  <p className="mt-0.5 text-[11.5px] text-slate-500">{history.machine.line}</p>
                </div>
                <div className="text-right">
                  <div className="num text-[22px] font-bold leading-none text-slate-900">
                    {history.stats.completionRate}
                    <span className="text-[12px] font-medium text-slate-400"> %</span>
                  </div>
                  <div className="text-[10px] uppercase tracking-[0.1em] text-slate-500">completed</div>
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-5 gap-2" data-testid="machine-stats">
                {[
                  { label: 'Jobs', value: history.stats.total, icon: ClipboardList, tone: 'text-slate-800' },
                  { label: 'Completed', value: history.stats.completed, icon: CheckCircle2, tone: 'text-emerald-700' },
                  { label: 'Open', value: history.stats.open, icon: Wrench, tone: 'text-sky-700' },
                  { label: 'Overdue', value: history.stats.overdue, icon: AlertTriangle, tone: 'text-rose-700' },
                  {
                    label: 'Avg slip',
                    value: history.stats.averageSlipDays == null ? '—' : `${history.stats.averageSlipDays} d`,
                    icon: AlertTriangle,
                    tone: 'text-slate-700'
                  }
                ].map((stat) => (
                  <div key={stat.label} className="rounded-md border border-slate-200 px-2.5 py-2">
                    <dt className="flex items-center gap-1 text-[9.5px] uppercase tracking-[0.1em] text-slate-500">
                      <stat.icon size={10} className="shrink-0" />
                      {stat.label}
                    </dt>
                    <dd className={`num mt-0.5 text-[15px] font-semibold ${stat.tone}`}>{stat.value}</dd>
                  </div>
                ))}
              </dl>

              <p className="mt-3 text-[11px] text-slate-500">
                Last completed {history.stats.lastCompletedAt ? shortDate(history.stats.lastCompletedAt) : 'never'} ·{' '}
                {history.parts.length === 0
                  ? 'no parts taken from the store'
                  : `${history.parts.length} part${history.parts.length === 1 ? '' : 's'} taken from the store`}
              </p>
            </header>

            {history.parts.length > 0 && (
              <section className="rounded-lg border border-slate-200 bg-white">
                <h2 className="border-b border-slate-200 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                  Parts used on this machine
                </h2>
                <table className="w-full text-[11.5px]" data-testid="machine-parts">
                  <tbody>
                    {history.parts.map((p) => (
                      <tr key={p.code} className="border-b border-slate-100 last:border-0">
                        <td className="num w-[86px] px-4 py-1.5 font-medium text-slate-800">{p.code}</td>
                        <td className="px-2 py-1.5 text-slate-700">{p.name}</td>
                        <td className="num w-[86px] px-2 py-1.5 text-right text-slate-800">
                          {p.qty} {p.unit}
                        </td>
                        <td className="num w-[86px] px-4 py-1.5 text-right text-slate-500">{shortDate(p.lastAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            <section className="rounded-lg border border-slate-200 bg-white">
              <h2 className="border-b border-slate-200 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                Every job on this machine
              </h2>
              {history.tasks.length === 0 && (
                <p className="px-4 py-6 text-[12px] text-slate-500">No work has been recorded on this machine yet.</p>
              )}
              <ul data-testid="machine-timeline">
                {history.tasks.map((t) => (
                  <li key={t.id} className="flex items-start gap-3 border-b border-slate-100 px-4 py-2.5 last:border-0">
                    <div className="num w-[64px] shrink-0 pt-0.5 text-[10.5px] text-slate-500">
                      {shortDate(t.plannedEnd)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-medium text-slate-800">{t.title}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-slate-500">
                        <span>{t.technicianName ?? 'unassigned'}</span>
                        {t.categoryName && <span>· {t.categoryName}</span>}
                        {t.actualEnd && <span>· finished {shortDate(t.actualEnd)}</span>}
                        {t.delayReason && <span className="text-orange-600">· {t.delayReason}</span>}
                        {t.parts.length > 0 && <span>· {t.parts.length} part{t.parts.length === 1 ? '' : 's'}</span>}
                      </div>
                    </div>
                    <div className="w-[74px] shrink-0">
                      <div className="h-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${t.status === 'completed' ? 'bg-emerald-500' : t.overdue ? 'bg-rose-500' : 'bg-sky-500'}`}
                          style={{ width: `${t.progress}%` }}
                        />
                      </div>
                      <div className="num mt-0.5 text-right text-[9.5px] text-slate-500">{t.progress}%</div>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.06em] ${statusChip(t)}`}
                    >
                      {statusText(t)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </section>
    </div>
  )
}
