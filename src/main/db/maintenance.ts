import type { Db } from './driver'
import { addDays, daysBetween, todayIso } from './seed'
import type {
  AssetRow,
  HistoryRow,
  MaintenanceSummary,
  ScheduleRow
} from '../../shared/types'

interface PlanQueryRow {
  id: number
  asset_id: number
  tag: string
  asset_name: string
  line: string
  criticality: string
  title: string
  task_code: string
  interval_days: number
  est_hours: number
  assigned_to: string
  priority: string
  last_done: string
  next_due: string
  notes: string | null
  source: string
}

function toScheduleRow(r: PlanQueryRow, today: string): ScheduleRow {
  const daysUntil = daysBetween(today, r.next_due)
  return {
    planId: r.id,
    assetId: r.asset_id,
    assetTag: r.tag,
    assetName: r.asset_name,
    line: r.line,
    criticality: r.criticality,
    title: r.title,
    taskCode: r.task_code,
    intervalDays: r.interval_days,
    estHours: r.est_hours,
    assignedTo: r.assigned_to,
    priority: r.priority,
    lastDone: r.last_done,
    nextDue: r.next_due,
    notes: r.notes,
    daysUntil,
    state: daysUntil < 0 ? 'overdue' : daysUntil <= 7 ? 'due-soon' : 'scheduled',
    source: r.source
  }
}

const PLAN_SELECT = `
  SELECT p.*, a.tag, a.name AS asset_name, a.line, a.criticality
  FROM pm_plans p
  JOIN assets a ON a.id = p.asset_id
`

export function getSchedule(db: Db): ScheduleRow[] {
  const today = todayIso()
  const rows = db.prepare(`${PLAN_SELECT} ORDER BY p.next_due ASC`).all() as PlanQueryRow[]
  return rows.map((r) => toScheduleRow(r, today))
}

export function getSummary(db: Db): MaintenanceSummary {
  const today = todayIso()
  const rows = getSchedule(db)
  const since = addDays(today, -90)

  const hist = db
    .prepare('SELECT COUNT(*) AS total, SUM(on_time) AS onTime FROM maintenance_history WHERE due_at >= ?')
    .get(since) as { total: number; onTime: number | null }

  const assetCount = db.prepare('SELECT COUNT(*) AS n FROM assets').get() as { n: number }
  const covered = db.prepare('SELECT COUNT(DISTINCT asset_id) AS n FROM pm_plans').get() as { n: number }

  const overdue = rows.filter((r) => r.state === 'overdue')
  const due7 = rows.filter((r) => r.daysUntil >= 0 && r.daysUntil <= 7)
  const due30 = rows.filter((r) => r.daysUntil >= 0 && r.daysUntil <= 30)

  return {
    overdue: overdue.length,
    overdueHours: Math.round(overdue.reduce((s, r) => s + r.estHours, 0) * 10) / 10,
    dueToday: rows.filter((r) => r.daysUntil === 0).length,
    due7: due7.length,
    due30: due30.length,
    plannedHours7: Math.round(due7.reduce((s, r) => s + r.estHours, 0) * 10) / 10,
    compliance90: hist.total > 0 ? Math.round(((hist.onTime ?? 0) / hist.total) * 1000) / 10 : 0,
    scheduledSampled: hist.total,
    assets: assetCount.n,
    assetsCovered: covered.n,
    totalPlans: rows.length,
    today
  }
}

export function getAssets(db: Db): AssetRow[] {
  const today = todayIso()
  const rows = db
    .prepare(
      `SELECT a.id, a.tag, a.name, a.line, a.criticality, a.commissioned,
              COUNT(p.id) AS plan_count,
              MIN(p.next_due) AS next_due,
              MAX(p.last_done) AS last_done
       FROM assets a
       LEFT JOIN pm_plans p ON p.asset_id = a.id
       GROUP BY a.id
       ORDER BY a.criticality = 'critical' DESC, a.tag ASC`
    )
    .all() as {
    id: number
    tag: string
    name: string
    line: string
    criticality: string
    commissioned: string
    plan_count: number
    next_due: string | null
    last_done: string | null
  }[]

  return rows.map((r) => {
    const daysUntil = r.next_due ? daysBetween(today, r.next_due) : null
    return {
      id: r.id,
      tag: r.tag,
      name: r.name,
      line: r.line,
      criticality: r.criticality,
      commissioned: r.commissioned,
      planCount: r.plan_count,
      nextDue: r.next_due,
      lastDone: r.last_done,
      daysUntil,
      state: daysUntil === null ? 'unscheduled' : daysUntil < 0 ? 'overdue' : daysUntil <= 7 ? 'due-soon' : 'ok'
    }
  })
}

export function getHistory(db: Db, limit = 40): HistoryRow[] {
  const rows = db
    .prepare(
      `SELECT h.id, h.completed_at, h.due_at, h.completed_by, h.hours, h.on_time,
              a.tag, a.name AS asset_name, p.title, p.task_code
       FROM maintenance_history h
       JOIN assets a ON a.id = h.asset_id
       JOIN pm_plans p ON p.id = h.plan_id
       ORDER BY h.completed_at DESC, h.id DESC
       LIMIT ?`
    )
    .all(limit) as {
    id: number
    completed_at: string
    due_at: string
    completed_by: string
    hours: number
    on_time: number
    tag: string
    asset_name: string
    title: string
    task_code: string
  }[]

  return rows.map((r) => ({
    id: r.id,
    completedAt: r.completed_at,
    dueAt: r.due_at,
    completedBy: r.completed_by,
    hours: r.hours,
    onTime: r.on_time === 1,
    assetTag: r.tag,
    assetName: r.asset_name,
    title: r.title,
    taskCode: r.task_code
  }))
}

export interface CompletionResult {
  ok: boolean
  planId: number
  completedAt: string
  nextDue: string
  onTime: boolean
  error?: string
}

/**
 * Marks a plan as done: appends a history row and rolls the schedule forward by one interval.
 * This is a real write — the UI's numbers move because the database changed.
 */
export function completePlan(db: Db, planId: number, completedBy = 'Operator'): CompletionResult {
  const today = todayIso()
  const plan = db.prepare('SELECT * FROM pm_plans WHERE id = ?').get(planId) as
    | {
        id: number
        asset_id: number
        next_due: string
        interval_days: number
        est_hours: number
      }
    | undefined

  if (!plan) {
    return { ok: false, planId, completedAt: today, nextDue: today, onTime: false, error: 'Plan not found' }
  }

  const onTime = daysBetween(today, plan.next_due) >= 0
  const nextDue = addDays(today, plan.interval_days)

  db.exec('BEGIN')
  try {
    db.prepare(
      `INSERT INTO maintenance_history
         (plan_id, asset_id, completed_at, due_at, completed_by, hours, on_time, notes, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(planId, plan.asset_id, today, plan.next_due, completedBy, plan.est_hours, onTime ? 1 : 0, null, 'sim')

    db.prepare('UPDATE pm_plans SET last_done = ?, next_due = ? WHERE id = ?').run(today, nextDue, planId)
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    return {
      ok: false,
      planId,
      completedAt: today,
      nextDue: plan.next_due,
      onTime,
      error: err instanceof Error ? err.message : String(err)
    }
  }

  return { ok: true, planId, completedAt: today, nextDue, onTime }
}
