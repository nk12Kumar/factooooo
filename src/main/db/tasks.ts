import type { Db } from './driver'
import type {
  Category,
  DashboardData,
  Machine,
  TaskInput,
  TaskRow,
  Technician
} from '../../shared/types'
import { todayIso } from '../lib/dates'

/**
 * Work orders: the task model the application is built around.
 *
 * A task is planned, assigned, started, progressed and finished. It can also be delayed, and a delay
 * has to say why — an unexplained slip is the thing that makes a maintenance record useless.
 *
 * Everything derived (overdue, completion percentage, counts) is computed here from the rows, so the
 * dashboard and the task list can never disagree about how many jobs are late.
 */

const PRIORITIES = ['low', 'medium', 'high'] as const
const STATUSES = ['not_started', 'in_progress', 'completed', 'delayed'] as const

export interface TaskFilter {
  status?: string | null
  technicianId?: number | null
  machineId?: number | null
  from?: string | null
  to?: string | null
  query?: string | null
}

interface TaskDbRow {
  id: number
  machine_id: number
  machine_code: string
  machine_name: string
  line: string
  category_id: number | null
  category_name: string | null
  category_colour: string | null
  technician_id: number | null
  technician_name: string | null
  title: string
  description: string | null
  planned_start: string
  planned_end: string
  actual_start: string | null
  actual_end: string | null
  priority: 'low' | 'medium' | 'high'
  status: 'not_started' | 'in_progress' | 'completed' | 'delayed'
  progress: number
  remarks: string | null
  delay_reason: string | null
  updated_at: string
}

/** Overdue means the planned finish has passed and the job is not completed. */
export function isOverdue(task: { plannedEnd: string; status: string }, today = todayIso()): boolean {
  return task.status !== 'completed' && task.plannedEnd < today
}

function toTask(r: TaskDbRow, today = todayIso()): TaskRow {
  const row: Omit<TaskRow, 'overdue'> = {
    id: r.id,
    machineId: r.machine_id,
    machineCode: r.machine_code,
    machineName: r.machine_name,
    line: r.line,
    categoryId: r.category_id,
    categoryName: r.category_name,
    categoryColour: r.category_colour,
    technicianId: r.technician_id,
    technicianName: r.technician_name,
    title: r.title,
    description: r.description,
    plannedStart: r.planned_start,
    plannedEnd: r.planned_end,
    actualStart: r.actual_start,
    actualEnd: r.actual_end,
    priority: r.priority,
    status: r.status,
    progress: r.progress,
    remarks: r.remarks,
    delayReason: r.delay_reason,
    updatedAt: r.updated_at
  }
  return { ...row, overdue: isOverdue(row, today) }
}

const SELECT_BASE = `
  SELECT t.id, t.machine_id, m.code AS machine_code, m.name AS machine_name, m.line,
         t.category_id, c.name AS category_name, c.colour AS category_colour,
         t.technician_id, tech.name AS technician_name,
         t.title, t.description, t.planned_start, t.planned_end, t.actual_start, t.actual_end,
         t.priority, t.status, t.progress, t.remarks, t.delay_reason, t.updated_at
  FROM tasks t
  JOIN machines m ON m.id = t.machine_id
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN technicians tech ON tech.id = t.technician_id`

export function listMachines(db: Db): Machine[] {
  return (db.prepare('SELECT id, code, name, line, location, criticality FROM machines ORDER BY code').all() as {
    id: number
    code: string
    name: string
    line: string
    location: string | null
    criticality: string
  }[]).map((m) => ({
    id: m.id,
    code: m.code,
    name: m.name,
    line: m.line,
    location: m.location,
    criticality: m.criticality
  }))
}

export function listTechnicians(db: Db): Technician[] {
  return (db.prepare('SELECT id, name, role, active FROM technicians ORDER BY role DESC, name').all() as {
    id: number
    name: string
    role: 'supervisor' | 'technician'
    active: number
  }[]).map((t) => ({ id: t.id, name: t.name, role: t.role, active: t.active === 1 }))
}

export function listCategories(db: Db): Category[] {
  return (db.prepare('SELECT id, name, colour FROM categories ORDER BY name').all() as {
    id: number
    name: string
    colour: string
  }[]).map((c) => ({ id: c.id, name: c.name, colour: c.colour }))
}

export function listTasks(db: Db, filter: TaskFilter = {}): TaskRow[] {
  const where: string[] = []
  const params: unknown[] = []

  if (filter.status) {
    where.push('t.status = ?')
    params.push(filter.status)
  }
  if (filter.technicianId) {
    where.push('t.technician_id = ?')
    params.push(filter.technicianId)
  }
  if (filter.machineId) {
    where.push('t.machine_id = ?')
    params.push(filter.machineId)
  }
  if (filter.from) {
    where.push('t.planned_end >= ?')
    params.push(filter.from)
  }
  if (filter.to) {
    where.push('t.planned_start <= ?')
    params.push(filter.to)
  }
  if (filter.query) {
    where.push('(t.title LIKE ? OR m.code LIKE ? OR m.name LIKE ? OR t.remarks LIKE ?)')
    const like = `%${filter.query.replace(/[%_]/g, '')}%`
    params.push(like, like, like, like)
  }

  const sql = `${SELECT_BASE}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}
    ORDER BY CASE t.status WHEN 'delayed' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'not_started' THEN 2 ELSE 3 END,
             t.planned_end ASC, t.id ASC`

  return (db.prepare(sql).all(...params) as TaskDbRow[]).map((r) => toTask(r))
}

export function getTask(db: Db, id: number): TaskRow | null {
  const row = db.prepare(`${SELECT_BASE} WHERE t.id = ?`).get(id) as TaskDbRow | undefined
  return row ? toTask(row) : null
}

/**
 * The dashboard counts. Every figure comes from the same rows the task list shows, including the
 * overdue count, which is derived from planned dates rather than stored as a status.
 */
export function dashboard(db: Db): DashboardData {
  const tasks = listTasks(db)
  const today = todayIso()

  const byStatus = { not_started: 0, in_progress: 0, completed: 0, delayed: 0 }
  for (const t of tasks) byStatus[t.status] += 1

  const overdue = tasks.filter((t) => t.overdue).length
  const completed = byStatus.completed
  const total = tasks.length
  const completionPct = total === 0 ? 0 : Math.round((completed / total) * 1000) / 10

  // "Due this week" is what a supervisor needs on a Monday morning.
  const weekEnd = new Date(`${today}T00:00:00Z`)
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 7)
  const weekIso = weekEnd.toISOString().slice(0, 10)
  const dueThisWeek = tasks.filter(
    (t) => t.status !== 'completed' && t.plannedEnd >= today && t.plannedEnd <= weekIso
  ).length

  const recent = [...tasks]
    .sort((a, b) => (a.updatedAt === b.updatedAt ? b.id - a.id : b.updatedAt.localeCompare(a.updatedAt)))
    .slice(0, 8)

  return {
    total,
    notStarted: byStatus.not_started,
    inProgress: byStatus.in_progress,
    completed,
    delayed: byStatus.delayed,
    overdue,
    completionPct,
    dueThisWeek,
    machines: listMachines(db).length,
    technicians: listTechnicians(db).filter((t) => t.active && t.role === 'technician').length,
    recent
  }
}

export interface SaveResult {
  ok: boolean
  task?: TaskRow
  error?: string
}

/**
 * Create or update a task.
 *
 * The rules that keep the data honest: dates must run forwards, a completed job is 100 % done and has
 * a finish date, and a delay must carry a reason. Without those, the dashboard can show a job that is
 * "completed" at 40 % with no end date, and nobody would trust any number on the screen.
 */
export function saveTask(db: Db, input: TaskInput): SaveResult {
  const title = (input.title ?? '').trim()
  if (title.length < 3) return { ok: false, error: 'Give the task a title of at least 3 characters.' }
  if (!input.machineId) return { ok: false, error: 'Choose the machine this task is for.' }
  if (!input.plannedStart || !input.plannedEnd) return { ok: false, error: 'Planned start and finish are required.' }
  if (input.plannedEnd < input.plannedStart) {
    return { ok: false, error: 'The planned finish cannot be before the planned start.' }
  }

  const status = STATUSES.includes(input.status as (typeof STATUSES)[number]) ? input.status! : 'not_started'
  const priority = PRIORITIES.includes(input.priority as (typeof PRIORITIES)[number]) ? input.priority! : 'medium'
  let progress = Math.max(0, Math.min(100, Math.round(Number(input.progress ?? 0) || 0)))

  if (input.actualStart && input.actualEnd && input.actualEnd < input.actualStart) {
    return { ok: false, error: 'The actual finish cannot be before the actual start.' }
  }
  if (status === 'completed') {
    progress = 100
    if (!input.actualEnd) return { ok: false, error: 'A completed task needs an actual finish date.' }
  }
  if (status === 'delayed' && !(input.delayReason ?? '').trim()) {
    return { ok: false, error: 'Say why the task is delayed — the reason is the useful part.' }
  }

  const now = new Date().toISOString()
  const fields = [
    input.machineId,
    input.categoryId ?? null,
    input.technicianId ?? null,
    title,
    (input.description ?? '').trim() || null,
    input.plannedStart,
    input.plannedEnd,
    input.actualStart || null,
    input.actualEnd || null,
    priority,
    status,
    progress,
    (input.remarks ?? '').trim() || null,
    (input.delayReason ?? '').trim() || null
  ]

  if (input.id) {
    const exists = db.prepare('SELECT id FROM tasks WHERE id = ?').get(input.id)
    if (!exists) return { ok: false, error: 'That task no longer exists.' }
    db.prepare(
      `UPDATE tasks SET machine_id = ?, category_id = ?, technician_id = ?, title = ?, description = ?,
        planned_start = ?, planned_end = ?, actual_start = ?, actual_end = ?, priority = ?, status = ?,
        progress = ?, remarks = ?, delay_reason = ?, updated_at = ?
       WHERE id = ?`
    ).run(...fields, now, input.id)
    return { ok: true, task: getTask(db, input.id) ?? undefined }
  }

  const res = db
    .prepare(
      `INSERT INTO tasks (machine_id, category_id, technician_id, title, description, planned_start,
        planned_end, actual_start, actual_end, priority, status, progress, remarks, delay_reason,
        created_at, updated_at, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sim')`
    )
    .run(...fields, now, now)

  return { ok: true, task: getTask(db, Number(res.lastInsertRowid)) ?? undefined }
}

export function deleteTask(db: Db, id: number): { ok: boolean; error?: string } {
  const exists = db.prepare('SELECT id FROM tasks WHERE id = ?').get(id)
  if (!exists) return { ok: false, error: 'That task no longer exists.' }
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id)
  return { ok: true }
}

/** Machine-wise status, for the reports screen. */
export function statusByMachine(db: Db): { code: string; name: string; total: number; completed: number; overdue: number }[] {
  return db
    .prepare(
      `SELECT m.code, m.name,
              COUNT(t.id) AS total,
              SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END) AS completed,
              SUM(CASE WHEN t.status <> 'completed' AND t.planned_end < date('now') THEN 1 ELSE 0 END) AS overdue
       FROM machines m LEFT JOIN tasks t ON t.machine_id = m.id
       GROUP BY m.id ORDER BY m.code`
    )
    .all() as { code: string; name: string; total: number; completed: number; overdue: number }[]
}
