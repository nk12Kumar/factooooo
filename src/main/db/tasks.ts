import type { Db } from './driver'
import type {
  Category,
  DashboardData,
  Machine,
  MachineRecord,
  TaskInput,
  TaskRow,
  Technician
} from '../../shared/types'
import { todayIso, nextOccurrence } from '../lib/dates'
import { consumeParts } from './parts'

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
  /** sort by a named column; anything unrecognised falls back to the urgency order */
  sortBy?: string | null
  sortDir?: 'asc' | 'desc' | null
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
  photo_path: string | null
  recurrence: 'none' | 'days' | 'weekly' | 'monthly' | 'quarterly' | 'yearly'
  recurrence_days: number | null
  recurrence_of: number | null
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
    updatedAt: r.updated_at,
    photoPath: r.photo_path,
    recurrence: r.recurrence ?? 'none',
    recurrenceDays: r.recurrence_days,
    recurrenceOf: r.recurrence_of,
    parts: []
  }
  return { ...row, overdue: isOverdue(row, today) }
}

const SELECT_BASE = `
  SELECT t.id, t.machine_id, m.code AS machine_code, m.name AS machine_name, m.line,
         t.category_id, c.name AS category_name, c.colour AS category_colour,
         t.technician_id, tech.name AS technician_name,
         t.title, t.description, t.planned_start, t.planned_end, t.actual_start, t.actual_end,
         t.priority, t.status, t.progress, t.remarks, t.delay_reason, t.updated_at, t.photo_path,
         t.recurrence, t.recurrence_days, t.recurrence_of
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

  /**
   * Sorting is a whitelist, not string interpolation.
   *
   * The column comes from a query string the renderer controls, so it is mapped here to a fixed
   * expression; anything unrecognised falls back to the urgency order rather than reaching the database.
   */
  const SORTS: Record<string, string> = {
    due: 't.planned_end',
    start: 't.planned_start',
    machine: 'm.code',
    title: 't.title COLLATE NOCASE',
    technician: "COALESCE(tech.name, 'zzz')",
    priority: "CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END",
    status:
      "CASE t.status WHEN 'delayed' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'not_started' THEN 2 ELSE 3 END",
    progress: 't.progress',
    updated: 't.updated_at'
  }
  const sortColumn = filter.sortBy ? SORTS[filter.sortBy] : undefined
  const direction = filter.sortDir === 'desc' ? 'DESC' : 'ASC'

  const order = sortColumn
    ? `ORDER BY ${sortColumn} ${direction}, t.id ${direction}`
    : `ORDER BY CASE t.status WHEN 'delayed' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'not_started' THEN 2 ELSE 3 END,
             t.planned_end ASC, t.id ASC`

  const sql = `${SELECT_BASE}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}
    ${order}`

  const rows = (db.prepare(sql).all(...params) as TaskDbRow[]).map((r) => toTask(r))
  return withParts(db, rows)
}

/** One query for every task's parts, then grouped in memory — avoids a query per row. */
export function withParts(db: Db, tasks: TaskRow[]): TaskRow[] {
  if (tasks.length === 0) return tasks
  const ids = tasks.map((t) => t.id)
  const placeholders = ids.map(() => '?').join(',')
  const rows = db
    .prepare(
      `SELECT tp.task_id, tp.part_id, tp.qty, p.code, p.name, p.unit, p.on_hand
       FROM task_parts tp JOIN parts p ON p.id = tp.part_id
       WHERE tp.task_id IN (${placeholders})
       ORDER BY p.code`
    )
    .all(...ids) as {
    task_id: number
    part_id: number
    qty: number
    code: string
    name: string
    unit: string
    on_hand: number
  }[]

  const byTask = new Map<number, TaskRow['parts']>()
  for (const r of rows) {
    const list = byTask.get(r.task_id) ?? []
    list.push({
      partId: r.part_id,
      code: r.code,
      name: r.name,
      unit: r.unit,
      qty: r.qty,
      onHand: r.on_hand,
      enough: r.on_hand >= r.qty
    })
    byTask.set(r.task_id, list)
  }
  return tasks.map((t) => ({ ...t, parts: byTask.get(t.id) ?? [] }))
}

export function partsForTask(db: Db, taskId: number): TaskRow['parts'] {
  const task = getTask(db, taskId)
  return task ? withParts(db, [task])[0].parts : []
}

export function getTask(db: Db, id: number): TaskRow | null {
  const row = db.prepare(`${SELECT_BASE} WHERE t.id = ?`).get(id) as TaskDbRow | undefined
  if (!row) return null
  return withParts(db, [toTask(row)])[0]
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
  /** things worth saying after a successful save, e.g. a part that could not be taken */
  warnings?: string[]
  /** when a repeating job scheduled its next occurrence, the date it will be due */
  nextDue?: string | null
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

  const RECURRENCES = ['none', 'days', 'weekly', 'monthly', 'quarterly', 'yearly'] as const
  const recurrence = RECURRENCES.includes(input.recurrence as (typeof RECURRENCES)[number])
    ? (input.recurrence as (typeof RECURRENCES)[number])
    : 'none'
  const rawDays = Math.round(Number(input.recurrenceDays ?? 0) || 0)
  if (recurrence === 'days' && (!Number.isFinite(rawDays) || rawDays < 1)) {
    return { ok: false, error: 'Say how many days pass between repeats — at least 1.' }
  }
  // Clamped rather than refused: ten years is a legal repeat, ten thousand is a typo.
  const recurrenceDays = recurrence === 'days' ? Math.min(3650, rawDays) : null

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
    (input.delayReason ?? '').trim() || null,
    input.photoPath || null,
    recurrence,
    recurrenceDays
  ]

  const warnings: string[] = []

  const writeParts = (taskId: number) => {
    if (!input.parts) return
    db.prepare('DELETE FROM task_parts WHERE task_id = ?').run(taskId)
    for (const part of input.parts) {
      if (!Number.isFinite(part.qty) || part.qty <= 0) continue
      db.prepare('INSERT INTO task_parts (task_id, part_id, qty) VALUES (?, ?, ?)').run(taskId, part.partId, part.qty)
    }
  }

  /**
   * Parts come off the shelf when the job is marked completed, and only once. Marking it completed
   * again later must not take a second set — that is how a store count quietly becomes fiction.
   */
  const consumeOnCompletion = (taskId: number, previousStatus: string | null) => {
    if (status !== 'completed' || previousStatus === 'completed') return
    const needed = partsForTask(db, taskId)
    if (needed.length === 0) return
    const taken = consumeParts(
      db,
      input.machineId,
      null,
      needed.map((p) => ({ partId: p.partId, qty: p.qty })),
      now.slice(0, 10),
      'task',
      taskId
    )
    if (!taken.ok) {
      warnings.push(`Task completed, but parts were not deducted: ${taken.error}`)
    }
    warnings.push(...taken.warnings)
  }

  /**
   * A repeating job schedules its next occurrence when it is completed — once.
   *
   * The next dates come from the planned dates, not from the day it was closed: a job finished three weeks
   * late must not drag every future occurrence three weeks late with it. The child is never spawned twice,
   * because a job completed, reopened and completed again would otherwise double the work in the plant.
   */
  const scheduleNext = (taskId: number, previousStatus: string | null): string | null => {
    if (recurrence === 'none') return null
    if (status !== 'completed' || previousStatus === 'completed') return null

    const already = db.prepare('SELECT id FROM tasks WHERE recurrence_of = ?').get(taskId)
    if (already) return null

    const next = nextOccurrence(recurrence, recurrenceDays, input.plannedStart!, input.plannedEnd!)
    if (!next) return null

    const res = db
      .prepare(
        `INSERT INTO tasks (machine_id, category_id, technician_id, title, description, planned_start,
          planned_end, actual_start, actual_end, priority, status, progress, remarks, delay_reason,
          photo_path, recurrence, recurrence_days, recurrence_of, created_at, updated_at, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, 'not_started', 0, NULL, NULL, NULL, ?, ?, ?, ?, ?, 'user')`
      )
      .run(
        input.machineId,
        input.categoryId ?? null,
        input.technicianId ?? null,
        title,
        (input.description ?? '').trim() || null,
        next.start,
        next.end,
        priority,
        recurrence,
        recurrenceDays,
        taskId,
        now,
        now
      )

    const nextId = Number(res.lastInsertRowid)
    const parts = partsForTask(db, taskId)
    for (const part of parts) {
      db.prepare('INSERT INTO task_parts (task_id, part_id, qty) VALUES (?, ?, ?)').run(nextId, part.partId, part.qty)
    }
    return next.start
  }

  if (input.id) {
    const existing = db.prepare('SELECT id, status, machine_id FROM tasks WHERE id = ?').get(input.id) as
      | { id: number; status: string; machine_id: number }
      | undefined
    if (!existing) return { ok: false, error: 'That task no longer exists.' }
    db.prepare(
      `UPDATE tasks SET machine_id = ?, category_id = ?, technician_id = ?, title = ?, description = ?,
        planned_start = ?, planned_end = ?, actual_start = ?, actual_end = ?, priority = ?, status = ?,
        progress = ?, remarks = ?, delay_reason = ?, photo_path = COALESCE(?, photo_path),
        recurrence = ?, recurrence_days = ?, updated_at = ?
       WHERE id = ?`
    ).run(...fields, now, input.id)
    writeParts(input.id)
    consumeOnCompletion(input.id, existing.status)
    const nextDue = scheduleNext(input.id, existing.status)
    return { ok: true, task: getTask(db, input.id) ?? undefined, warnings, nextDue }
  }

  const res = db
    .prepare(
      `INSERT INTO tasks (machine_id, category_id, technician_id, title, description, planned_start,
        planned_end, actual_start, actual_end, priority, status, progress, remarks, delay_reason,
        photo_path, recurrence, recurrence_days, created_at, updated_at, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'user')`
    )
    .run(...fields, now, now)

  const taskId = Number(res.lastInsertRowid)
  writeParts(taskId)
  // A task created already completed is unusual but legal; its parts still come off the shelf.
  consumeOnCompletion(taskId, null)
  const nextDue = scheduleNext(taskId, null)

  return { ok: true, task: getTask(db, taskId) ?? undefined, warnings, nextDue }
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

/**
 * Everything that has ever happened to one machine.
 *
 * The counts are derived from the same task rows the screen lists, so a history page cannot claim four
 * completions while showing three. That was the whole reason overdue is derived rather than stored.
 */
const dayNumber = (iso: string): number => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, (m ?? 1) - 1, d ?? 1) / 86_400_000
}

export function machineHistory(db: Db, machineId: number): MachineRecord | null {
  const machine = db
    .prepare('SELECT id, code, name, line, location, criticality FROM machines WHERE id = ?')
    .get(machineId) as Machine | undefined
  if (!machine) return null

  const tasks = listTasks(db, { machineId })

  const completed = tasks.filter((t) => t.status === 'completed')
  const slips = completed
    .filter((t) => t.actualEnd)
    .map((t) => dayNumber(t.actualEnd!) - dayNumber(t.plannedEnd))

  const lastCompletedAt =
    completed
      .map((t) => t.actualEnd)
      .filter((d): d is string => Boolean(d))
      .sort()
      .at(-1) ?? null

  // Parts actually taken for this machine, summed across jobs.
  const partRows = db
    .prepare(
      `SELECT p.code, p.name, p.unit, SUM(pu.qty) AS qty, MAX(pu.at) AS last_at
       FROM part_usage pu
       JOIN parts p ON p.id = pu.part_id
       JOIN tasks t ON t.id = pu.task_id
       WHERE t.machine_id = ?
       GROUP BY p.id
       ORDER BY qty DESC, p.code`
    )
    .all(machineId) as { code: string; name: string; unit: string; qty: number; last_at: string }[]

  return {
    machine,
    tasks,
    stats: {
      total: tasks.length,
      completed: completed.length,
      inProgress: tasks.filter((t) => t.status === 'in_progress').length,
      notStarted: tasks.filter((t) => t.status === 'not_started').length,
      delayed: tasks.filter((t) => t.status === 'delayed').length,
      overdue: tasks.filter((t) => t.overdue).length,
      open: tasks.filter((t) => t.status !== 'completed').length,
      completionRate: tasks.length === 0 ? 0 : Math.round((completed.length / tasks.length) * 1000) / 10,
      lastCompletedAt,
      averageSlipDays:
        slips.length === 0 ? null : Math.round((slips.reduce((a, b) => a + b, 0) / slips.length) * 10) / 10
    },
    parts: partRows.map((r) => ({
      code: r.code,
      name: r.name,
      unit: r.unit,
      qty: r.qty,
      lastAt: r.last_at
    }))
  }
}

/**
 * Removing the demonstration work.
 *
 * Seeded rows carry source='demo' and anything a person types carries source='user', so this deletes
 * exactly the sample plant and never a real job. A database created before that marking existed has
 * everything as 'sim' and is reported honestly rather than guessed at.
 */
export function demoTaskCount(db: Db): number {
  const row = db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE source = 'demo'").get() as { n: number }
  return row.n
}

export function clearDemoTasks(db: Db): { ok: boolean; removed: number; error?: string } {
  const row = db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE source = 'demo'").get() as { n: number }
  if (row.n === 0) {
    const legacy = db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE source = 'sim'").get() as { n: number }
    return {
      ok: false,
      removed: 0,
      error:
        legacy.n > 0
          ? 'This database was created before sample work was marked. Delete the demonstration rows by hand — nothing here can tell them apart from your own.'
          : 'There is no sample work left in this database.'
    }
  }
  db.prepare("DELETE FROM tasks WHERE source = 'demo'").run()
  return { ok: true, removed: row.n }
}
