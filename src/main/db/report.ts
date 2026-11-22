import type { Db } from './driver'
import { listTasks } from './tasks'
import { daysBetween } from '../lib/dates'
import type { MachineLine, MonthlyReport, TaskRow, TechnicianLine } from '../../shared/types'

export type { MachineLine, MonthlyReport }

/**
 * The monthly report, assembled from the same rows every screen uses.
 *
 * Definitions are fixed here so the report cannot drift from the dashboard:
 *  - a task belongs to the month its planned finish falls in (that is the commitment being reported);
 *  - on time means the actual finish was on or before the planned finish;
 *  - slip is the number of days late, counted only for tasks that actually finished.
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

export function monthlyReport(db: Db, year: number, month: number): MonthlyReport {
  const first = new Date(Date.UTC(year, month, 1))
  const last = new Date(Date.UTC(year, month + 1, 0))
  const from = first.toISOString().slice(0, 10)
  const to = last.toISOString().slice(0, 10)

  const tasks = listTasks(db, { from, to }).filter((t) => t.plannedEnd >= from && t.plannedEnd <= to)

  const completed = tasks.filter((t) => t.status === 'completed')
  const onTime = completed.filter((t) => t.actualEnd && t.actualEnd <= t.plannedEnd)
  const late = completed.length - onTime.length
  const slips = completed
    .filter((t) => t.actualEnd)
    .map((t) => Math.max(0, daysBetween(t.plannedEnd, t.actualEnd!)))
  const avgSlipDays = slips.length === 0 ? 0 : Math.round((slips.reduce((s, n) => s + n, 0) / slips.length) * 10) / 10

  const byMachine = new Map<string, MachineLine>()
  for (const task of tasks) {
    const line =
      byMachine.get(task.machineCode) ??
      ({ code: task.machineCode, name: task.machineName, total: 0, completed: 0, overdue: 0, completionPct: 0 } as MachineLine)
    line.total += 1
    if (task.status === 'completed') line.completed += 1
    if (task.overdue) line.overdue += 1
    line.completionPct = Math.round((line.completed / line.total) * 1000) / 10
    byMachine.set(task.machineCode, line)
  }

  /**
   * Who has to do the work.
   *
   * Grouped by the person on the job *now*: a job reassigned mid-month belongs to whoever has it, not to
   * whoever it was planned for. That is the figure a supervisor can act on. Unassigned work is its own
   * line rather than being folded into somebody's, because work with no owner is the finding.
   */
  const byTechnician = new Map<string, TechnicianLine>()
  for (const task of tasks) {
    const name = task.technicianName ?? 'Unassigned'
    const line =
      byTechnician.get(name) ??
      ({ name, total: 0, completed: 0, onTime: 0, overdue: 0, open: 0, completionPct: 0 } as TechnicianLine)
    line.total += 1
    if (task.status === 'completed') {
      line.completed += 1
      if (task.actualEnd && task.actualEnd <= task.plannedEnd) line.onTime += 1
    } else {
      line.open += 1
    }
    if (task.overdue) line.overdue += 1
    line.completionPct = Math.round((line.completed / line.total) * 1000) / 10
    byTechnician.set(name, line)
  }

  return {
    year,
    month,
    label: `${MONTHS[month]} ${year}`,
    from,
    to,
    total: tasks.length,
    completed: completed.length,
    inProgress: tasks.filter((t) => t.status === 'in_progress').length,
    delayed: tasks.filter((t) => t.status === 'delayed').length,
    notStarted: tasks.filter((t) => t.status === 'not_started').length,
    overdue: tasks.filter((t) => t.overdue).length,
    completionPct: tasks.length === 0 ? 0 : Math.round((completed.length / tasks.length) * 1000) / 10,
    onTime: onTime.length,
    late,
    avgSlipDays,
    machines: [...byMachine.values()].sort((a, b) => a.code.localeCompare(b.code)),
    technicians: [...byTechnician.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    tasks: tasks.sort((a, b) => a.plannedEnd.localeCompare(b.plannedEnd) || a.machineCode.localeCompare(b.machineCode))
  }
}
