import { useEffect, useState, type ComponentType } from 'react'
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Percent, Wrench } from 'lucide-react'
import type { DashboardData, TaskRow } from '@shared/types'
import { fmtDate } from '@/lib/format'

/**
 * The supervisor's first screen: how much maintenance exists, how much is done, what is late, and
 * what moved recently.
 *
 * Every number here comes from the same rows the Tasks screen lists, computed in the main process —
 * so a figure on this screen can never disagree with the table behind it.
 */

const STATUS_LABEL: Record<TaskRow['status'], string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
  delayed: 'Delayed'
}

const STATUS_STYLE: Record<TaskRow['status'], string> = {
  not_started: 'bg-slate-100 text-slate-600 ring-slate-200',
  in_progress: 'bg-orange-50 text-orange-700 ring-orange-200',
  completed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  delayed: 'bg-red-50 text-red-700 ring-red-200'
}

function Kpi({
  label,
  value,
  sub,
  tone = 'slate',
  icon: Icon
}: {
  label: string
  value: string | number
  sub: string
  tone?: 'slate' | 'green' | 'orange' | 'red' | 'blue'
  icon: ComponentType<{ size?: number; className?: string }>
}) {
  const tones = {
    slate: { ring: 'ring-slate-200', text: 'text-slate-900', chip: 'bg-slate-100 text-slate-600' },
    green: { ring: 'ring-emerald-200', text: 'text-emerald-700', chip: 'bg-emerald-50 text-emerald-700' },
    orange: { ring: 'ring-orange-200', text: 'text-orange-700', chip: 'bg-orange-50 text-orange-700' },
    red: { ring: 'ring-red-200', text: 'text-red-700', chip: 'bg-red-50 text-red-700' },
    blue: { ring: 'ring-sky-200', text: 'text-sky-700', chip: 'bg-sky-50 text-sky-700' }
  }[tone]

  return (
    <div className={`rounded-xl bg-white p-4 ring-1 ${tones.ring} shadow-[0_1px_2px_rgba(15,23,42,0.04)]`}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-slate-500">{label}</span>
        <span className={`rounded p-1 ${tones.chip}`}>
          <Icon size={12} />
        </span>
      </div>
      <div className={`num mt-2 text-[26px] font-semibold leading-none ${tones.text}`}>{value}</div>
      <div className="mt-1.5 text-[11px] leading-snug text-slate-500">{sub}</div>
    </div>
  )
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void window.factooooo.tasks
      .dashboard()
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  if (error) {
    return (
      <div role="alert" className="m-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] text-red-700">
        Could not load the dashboard: {error}
      </div>
    )
  }

  if (!data) {
    return <div className="m-6 text-[12.5px] text-slate-500">Loading the plant overview…</div>
  }

  return (
    <div data-testid="dashboard" className="mx-auto max-w-[1180px] px-7 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[21px] font-semibold tracking-tight text-slate-900">Dashboard</h1>
            <span className="num rounded border border-amber-300 bg-amber-50 px-1.5 py-[2px] text-[9.5px] font-semibold tracking-wider text-amber-700">
              SAMPLE DATA
            </span>
          </div>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-relaxed text-slate-600">
            Planned maintenance across {data.machines} machines and {data.technicians} technicians. Everything
            below is real data from the local database — the demonstration plant, not a connected factory.
          </p>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-semibold uppercase tracking-[0.11em] text-slate-500">Today</div>
          <div className="num mt-1 text-[12.5px] text-slate-700">{fmtDate(new Date().toISOString().slice(0, 10))}</div>
        </div>
      </header>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Total tasks" value={data.total} sub="planned maintenance jobs" icon={Wrench} tone="blue" />
        <Kpi label="Completed" value={data.completed} sub="closed and signed off" icon={CheckCircle2} tone="green" />
        <Kpi label="In progress" value={data.inProgress} sub="being worked on now" icon={Clock} tone="orange" />
        <Kpi label="Pending" value={data.notStarted} sub="not started yet" icon={CalendarClock} />
        <Kpi
          label="Overdue"
          value={data.overdue}
          sub={data.overdue > 0 ? 'past the planned finish' : 'nothing late'}
          icon={AlertTriangle}
          tone={data.overdue > 0 ? 'red' : 'slate'}
        />
        <Kpi
          label="Completion"
          value={`${data.completionPct}%`}
          sub={`${data.completed} of ${data.total} jobs`}
          icon={Percent}
          tone="green"
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <section className="rounded-xl bg-white p-4 ring-1 ring-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[13px] font-semibold text-slate-900">Recent maintenance activity</h2>
            <span className="text-[10.5px] text-slate-500">newest first</span>
          </div>

          <table className="mt-3 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200">
                {['Machine', 'Task', 'Technician', 'Planned', 'Status'].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="pb-2 pr-3 text-[9.5px] font-semibold uppercase tracking-[0.11em] text-slate-500"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.recent.map((task) => (
                <tr key={task.id} data-testid="recent-row" className="border-b border-slate-100 last:border-b-0">
                  <td className="num py-2 pr-3 text-[11.5px] font-semibold text-slate-800">{task.machineCode}</td>
                  <td className="max-w-[240px] truncate py-2 pr-3 text-[12px] text-slate-700">{task.title}</td>
                  <td className="truncate py-2 pr-3 text-[11.5px] text-slate-600">{task.technicianName ?? '—'}</td>
                  <td className="num py-2 pr-3 text-[11px] text-slate-500">{fmtDate(task.plannedEnd)}</td>
                  <td className="py-2">
                    <span
                      className={`num rounded px-1.5 py-[2px] text-[9.5px] font-semibold uppercase tracking-wide ring-1 ${
                        task.overdue ? 'bg-red-50 text-red-700 ring-red-200' : STATUS_STYLE[task.status]
                      }`}
                    >
                      {task.overdue ? 'Overdue' : STATUS_LABEL[task.status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="rounded-xl bg-white p-4 ring-1 ring-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <h2 className="text-[13px] font-semibold text-slate-900">Progress</h2>

          <div className="mt-3">
            <div className="flex items-baseline justify-between text-[11.5px] text-slate-600">
              <span>Overall completion</span>
              <span className="num font-semibold text-slate-900">{data.completionPct}%</span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                data-testid="completion-bar"
                className="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
                style={{ width: `${Math.max(2, data.completionPct)}%` }}
              />
            </div>
          </div>

          <dl className="mt-4 space-y-2">
            {[
              { label: 'Not started', value: data.notStarted, colour: 'bg-slate-400' },
              { label: 'In progress', value: data.inProgress, colour: 'bg-orange-500' },
              { label: 'Completed', value: data.completed, colour: 'bg-emerald-500' },
              { label: 'Delayed', value: data.delayed, colour: 'bg-red-500' }
            ].map((row) => (
              <div key={row.label} className="flex items-center gap-2 text-[11.5px]">
                <span className={`h-2 w-2 rounded-full ${row.colour}`} aria-hidden="true" />
                <dt className="flex-1 text-slate-600">{row.label}</dt>
                <dd className="num font-semibold text-slate-800">{row.value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-4 rounded-lg bg-slate-50 p-3">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-slate-500">Due this week</div>
            <div className="num mt-1 text-[18px] font-semibold text-slate-900">{data.dueThisWeek}</div>
            <div className="text-[11px] text-slate-500">
              {data.overdue > 0
                ? `${data.overdue} job${data.overdue === 1 ? '' : 's'} already past the planned finish.`
                : 'Nothing past its planned finish.'}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
