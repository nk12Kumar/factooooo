import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import type { TaskRow } from '@shared/types'
import { fmtDate } from '@/lib/format'

/**
 * Month view.
 *
 * A task appears on the day it is due (its planned finish), which is how a maintenance planner reads a
 * calendar: what has to be done by when. Each day carries its own colour counts, and clicking a day
 * lists exactly those jobs underneath, so the grid never needs a legend to be understood.
 */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const iso = (d: Date) => d.toISOString().slice(0, 10)

function monthBounds(year: number, month: number) {
  const first = new Date(Date.UTC(year, month, 1))
  const last = new Date(Date.UTC(year, month + 1, 0))
  return { first, last, from: iso(first), to: iso(last) }
}

/** Monday-first grid that always shows whole weeks, including the days either side of the month. */
function buildGrid(year: number, month: number): { date: string; day: number; inMonth: boolean }[] {
  const { first, last } = monthBounds(year, month)
  const startOffset = (first.getUTCDay() + 6) % 7 // Monday = 0
  const cells: { date: string; day: number; inMonth: boolean }[] = []

  const start = new Date(first)
  start.setUTCDate(start.getUTCDate() - startOffset)

  for (let i = 0; i < 42; i++) {
    const d = new Date(start)
    d.setUTCDate(start.getUTCDate() + i)
    cells.push({ date: iso(d), day: d.getUTCDate(), inMonth: d >= first && d <= last })
  }
  return cells
}

const TONE: Record<string, string> = {
  completed: 'bg-emerald-500',
  in_progress: 'bg-orange-500',
  delayed: 'bg-red-500',
  not_started: 'bg-slate-400'
}

export default function Calendar({ today = iso(new Date()) }: { today?: string }) {
  const now = new Date(`${today}T00:00:00Z`)
  const [year, setYear] = useState(now.getUTCFullYear())
  const [month, setMonth] = useState(now.getUTCMonth())
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [selected, setSelected] = useState<string>(today)
  // True once the user has clicked a day; only then is their choice left alone. Without this, the
  // auto-select that lands on the first busy day fights the user, or sticks on an empty first-of-month.
  const [pickedByUser, setPickedByUser] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { from, to } = useMemo(() => monthBounds(year, month), [year, month])
  const grid = useMemo(() => buildGrid(year, month), [year, month])

  useEffect(() => {
    setError(null)
    void window.factooooo.tasks
      .list({ from, to })
      .then(setTasks)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }, [from, to])

  const byDay = useMemo(() => {
    const map = new Map<string, TaskRow[]>()
    for (const task of tasks) {
      const list = map.get(task.plannedEnd) ?? []
      list.push(task)
      map.set(task.plannedEnd, list)
    }
    return map
  }, [tasks])

  const monthTasks = tasks.filter((t) => t.plannedEnd >= from && t.plannedEnd <= to)
  const summary = {
    total: monthTasks.length,
    completed: monthTasks.filter((t) => t.status === 'completed').length,
    delayed: monthTasks.filter((t) => t.status === 'delayed').length,
    overdue: monthTasks.filter((t) => t.overdue).length
  }

  const shift = (delta: number) => {
    const next = new Date(Date.UTC(year, month + delta, 1))
    setYear(next.getUTCFullYear())
    setMonth(next.getUTCMonth())
    // Drop the selection; the effect below lands on the first day that actually has work, so the
    // panel is never left describing a day outside the month or an empty one.
    setSelected('')
    setPickedByUser(false)
  }

  // On arrival (and after a month change) land on a day that has work, so the panel is not empty.
  useEffect(() => {
    if (tasks.length === 0) return
    if (pickedByUser && selected >= from && selected <= to) return
    const firstBusy = [...byDay.keys()].filter((d) => d >= from && d <= to).sort()[0]
    setSelected(firstBusy ?? from)
  }, [tasks, byDay, from, to, selected, pickedByUser])

  const selectedTasks = byDay.get(selected) ?? []

  return (
    <div data-testid="calendar-page" className="mx-auto max-w-[1180px] px-7 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[21px] font-semibold tracking-tight text-slate-900">Calendar</h1>
            <span className="num rounded border border-amber-300 bg-amber-50 px-1.5 py-[2px] text-[9.5px] font-semibold tracking-wider text-amber-700">
              SAMPLE DATA
            </span>
          </div>
          <p className="mt-1 text-[12.5px] text-slate-600">
            {summary.total} jobs due in {MONTHS[month]} · {summary.completed} completed · {summary.delayed}{' '}
            delayed · {summary.overdue} overdue
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => shift(-1)}
            data-testid="calendar-prev"
            className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
            aria-label="Previous month"
          >
            <ChevronLeft size={14} />
          </button>
          <span data-testid="calendar-month" className="num min-w-[132px] text-center text-[12.5px] font-semibold text-slate-800">
            {MONTHS[month]} {year}
          </span>
          <button
            onClick={() => shift(1)}
            data-testid="calendar-next"
            className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
            aria-label="Next month"
          >
            <ChevronRight size={14} />
          </button>
          <button
            onClick={() => {
              setYear(now.getUTCFullYear())
              setMonth(now.getUTCMonth())
              setSelected(today)
              setPickedByUser(true)
            }}
            data-testid="calendar-today"
            className="ml-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11.5px] text-slate-600 hover:bg-slate-50"
          >
            Today
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-[12px] text-red-700">
          {error}
        </div>
      )}

      <div className="mt-4 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
          {WEEKDAYS.map((d) => (
            <div
              key={d}
              className="px-2 py-2 text-center text-[9.5px] font-semibold uppercase tracking-[0.1em] text-slate-500"
            >
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7" data-testid="calendar-grid">
          {grid.map((cell) => {
            const dayTasks = byDay.get(cell.date) ?? []
            const isToday = cell.date === today
            const isSelected = cell.date === selected
            return (
              <button
                key={cell.date}
                data-testid="calendar-cell"
                data-date={cell.date}
                onClick={() => {
                  setSelected(cell.date)
                  setPickedByUser(true)
                }}
                className={[
                  'min-h-[86px] border-b border-r border-slate-200 p-1.5 text-left align-top transition-colors last:border-r-0',
                  cell.inMonth ? 'bg-white' : 'bg-slate-50/60',
                  isSelected ? 'ring-2 ring-inset ring-sky-400' : 'hover:bg-sky-50/40'
                ].join(' ')}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={[
                      'num text-[11px]',
                      cell.inMonth ? 'text-slate-700' : 'text-slate-400',
                      isToday ? 'rounded-full bg-sky-600 px-1.5 py-[1px] font-semibold text-white' : ''
                    ].join(' ')}
                  >
                    {cell.day}
                  </span>
                  {dayTasks.length > 2 && (
                    <span className="num text-[9.5px] text-slate-400">+{dayTasks.length - 2}</span>
                  )}
                </div>

                <div className="mt-1 space-y-0.5">
                  {dayTasks.slice(0, 2).map((task) => (
                    <div key={task.id} className="flex items-center gap-1">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          task.overdue ? 'bg-red-600' : TONE[task.status] ?? 'bg-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[9.5px] text-slate-600">{task.machineCode}</span>
                    </div>
                  ))}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4 text-[10.5px] text-slate-500">
        {[
          ['Completed', 'bg-emerald-500'],
          ['In progress', 'bg-orange-500'],
          ['Delayed', 'bg-red-500'],
          ['Not started', 'bg-slate-400'],
          ['Overdue', 'bg-red-600']
        ].map(([label, colour]) => (
          <span key={label} className="flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${colour}`} />
            {label}
          </span>
        ))}
      </div>

      <section className="mt-3 rounded-xl bg-white p-4 ring-1 ring-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-2">
          <CalendarDays size={13} className="text-slate-400" />
          <h2 className="text-[13px] font-semibold text-slate-900">{fmtDate(selected)}</h2>
          <span className="num text-[11px] text-slate-500">
            {selectedTasks.length} job{selectedTasks.length === 1 ? '' : 's'}
          </span>
        </div>

        {selectedTasks.length === 0 ? (
          <p data-testid="calendar-empty" className="mt-2 text-[12px] text-slate-500">
            Nothing scheduled to finish on this day.
          </p>
        ) : (
          <ul data-testid="calendar-day-list" className="mt-2 divide-y divide-slate-100">
            {selectedTasks.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="num w-[58px] shrink-0 text-[11.5px] font-semibold text-slate-800">
                  {task.machineCode}
                </span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-slate-700">{task.title}</span>
                <span className="truncate text-[11px] text-slate-500">{task.technicianName ?? 'unassigned'}</span>
                <span className="num text-[11px] text-slate-500">{task.progress}%</span>
                <span
                  className={`num rounded px-1.5 py-[2px] text-[9.5px] font-semibold uppercase tracking-wide ${
                    task.overdue
                      ? 'bg-red-600 text-white'
                      : task.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-700'
                        : task.status === 'in_progress'
                          ? 'bg-orange-50 text-orange-700'
                          : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {task.overdue ? 'overdue' : task.status.replace('_', ' ')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
