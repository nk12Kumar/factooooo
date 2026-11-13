import type { Db } from './driver'
import { addDays, daysBetween, todayIso } from '../lib/dates'
import type {
  AssetRow,
  HistoryRow,
  MaintenanceSummary,
  MeterReadingResult,
  PlanActionResult,
  ScheduleRow
} from '../../shared/types'
import { consumeParts } from './parts'

interface PlanQueryRow {
  id: number
  asset_id: number
  tag: string
  asset_name: string
  line: string
  criticality: string
  title: string
  task_code: string
  trigger_type: 'calendar' | 'meter'
  interval_days: number
  meter_unit: 'hours' | 'cycles' | null
  meter_interval: number | null
  meter_last: number | null
  runtime_hours: number
  cycle_count: number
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
  const isMeter = r.trigger_type === 'meter'

  const meterCurrent = r.meter_unit === 'cycles' ? r.cycle_count : r.runtime_hours
  const meterRemaining =
    isMeter && r.meter_interval != null && r.meter_last != null
      ? r.meter_last + r.meter_interval - meterCurrent
      : null
  const meterPct =
    meterRemaining !== null && r.meter_interval
      ? Math.max(0, Math.min(1, meterRemaining / r.meter_interval))
      : null

  // Due state comes from the meter for usage-based plans, from the calendar otherwise.
  const state: ScheduleRow['state'] = isMeter
    ? meterRemaining! <= 0
      ? 'overdue'
      : meterPct! <= 0.15
        ? 'due-soon'
        : 'scheduled'
    : daysUntil < 0
      ? 'overdue'
      : daysUntil <= 7
        ? 'due-soon'
        : 'scheduled'

  return {
    planId: r.id,
    assetId: r.asset_id,
    assetTag: r.tag,
    assetName: r.asset_name,
    line: r.line,
    criticality: r.criticality,
    title: r.title,
    taskCode: r.task_code,
    trigger: r.trigger_type,
    intervalDays: r.interval_days,
    meterUnit: r.meter_unit,
    meterInterval: r.meter_interval,
    meterCurrent: isMeter ? meterCurrent : null,
    meterRemaining,
    meterPct,
    estHours: r.est_hours,
    assignedTo: r.assigned_to,
    priority: r.priority,
    lastDone: r.last_done,
    nextDue: r.next_due,
    notes: r.notes,
    daysUntil,
    state,
    source: r.source
  }
}

const PLAN_SELECT = `
  SELECT p.*, a.tag, a.name AS asset_name, a.line, a.criticality,
         a.runtime_hours, a.cycle_count
  FROM pm_plans p
  JOIN assets a ON a.id = p.asset_id
`

const STATE_RANK: Record<ScheduleRow['state'], number> = { overdue: 0, 'due-soon': 1, scheduled: 2 }

/**
 * Ordering: most urgent state first, then urgency within the state — calendar plans by the date
 * they are due, usage-based plans by how much of their interval is left.
 */
function byUrgency(a: ScheduleRow, b: ScheduleRow): number {
  if (STATE_RANK[a.state] !== STATE_RANK[b.state]) return STATE_RANK[a.state] - STATE_RANK[b.state]
  if (a.trigger === 'meter' && b.trigger === 'meter') return (a.meterPct ?? 0) - (b.meterPct ?? 0)
  if (a.trigger !== b.trigger) return a.trigger === 'meter' ? 1 : -1
  return a.daysUntil - b.daysUntil
}

export function getSchedule(db: Db): ScheduleRow[] {
  const today = todayIso()
  const rows = db.prepare(PLAN_SELECT).all() as PlanQueryRow[]
  return rows.map((r) => toScheduleRow(r, today)).sort(byUrgency)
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
  // Derived from state, not from the raw date window: a usage plan can be "due soon" with a calendar
  // date further out, and an overdue plan must never be counted twice as upcoming.
  const due7 = rows.filter((r) => r.state === 'due-soon')
  const due30 = rows.filter(
    (r) =>
      r.state !== 'overdue' &&
      (r.trigger === 'meter' ? (r.meterPct ?? 0) <= 0.3 : r.daysUntil <= 30)
  )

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
  const schedule = getSchedule(db)

  // Asset state is derived from its plans, not from the earliest calendar date: an asset whose only
  // outstanding work is a usage-based plan past its threshold is genuinely overdue, and showing "ok"
  // because no date has slipped would contradict the schedule view.
  const plansByAsset = new Map<string, ScheduleRow[]>()
  for (const plan of schedule) {
    const list = plansByAsset.get(plan.assetTag) ?? []
    list.push(plan)
    plansByAsset.set(plan.assetTag, list)
  }

  const rows = db
    .prepare(
      `SELECT a.id, a.tag, a.name, a.line, a.criticality, a.commissioned,
              a.runtime_hours, a.cycle_count,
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
    runtime_hours: number
    cycle_count: number
    plan_count: number
    next_due: string | null
    last_done: string | null
  }[]

  return rows.map((r) => {
    const plans = plansByAsset.get(r.tag) ?? []
    const daysUntil = r.next_due ? daysBetween(today, r.next_due) : null

    const state: AssetRow['state'] =
      plans.some((p) => p.state === 'overdue')
        ? 'overdue'
        : plans.some((p) => p.state === 'due-soon')
          ? 'due-soon'
          : plans.length === 0
            ? 'unscheduled'
            : 'ok'

    return {
      id: r.id,
      tag: r.tag,
      name: r.name,
      line: r.line,
      criticality: r.criticality,
      commissioned: r.commissioned,
      planCount: r.plan_count,
      runtimeHours: r.runtime_hours,
      cycleCount: r.cycle_count,
      nextDue: r.next_due,
      lastDone: r.last_done,
      daysUntil,
      state
    }
  })
}

export function getHistory(db: Db, limit = 40): HistoryRow[] {
  const rows = db
    .prepare(
      `SELECT h.id, h.completed_at, h.due_at, h.completed_by, h.hours, h.on_time,
              h.photo_path, h.note,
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
    photo_path: string | null
    note: string | null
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
    taskCode: r.task_code,
    photoPath: r.photo_path,
    note: r.note
  }))
}

export interface CompletionResult {
  ok: boolean
  planId: number
  completedAt: string
  nextDue: string
  onTime: boolean
  error?: string
  /** things worth saying after a successful write, e.g. a part that is now low */
  warnings?: string[]
  /** the history row that was written, so the UI can attach a photo or parts to it */
  historyId?: number
}

/**
 * Marks a plan as done: appends a history row and rolls the schedule forward by one interval.
 * This is a real write — the UI's numbers move because the database changed.
 */
export interface CompletionExtras {
  note?: string | null
  photoPath?: string | null
  parts?: { partId: number; qty: number }[]
}

export function completePlan(
  db: Db,
  planId: number,
  completedBy = 'Operator',
  extras: CompletionExtras = {}
): CompletionResult {
  const today = todayIso()
  let historyId: number | null = null
  const plan = db
    .prepare(
      `SELECT p.id, p.asset_id, p.next_due, p.interval_days, p.est_hours,
              p.trigger_type, p.meter_unit, p.meter_interval, p.meter_last,
              a.runtime_hours, a.cycle_count
       FROM pm_plans p JOIN assets a ON a.id = p.asset_id
       WHERE p.id = ?`
    )
    .get(planId) as
    | {
        id: number
        asset_id: number
        next_due: string
        interval_days: number
        est_hours: number
        trigger_type: 'calendar' | 'meter'
        meter_unit: 'hours' | 'cycles' | null
        meter_interval: number | null
        meter_last: number | null
        runtime_hours: number
        cycle_count: number
      }
    | undefined

  if (!plan) {
    return { ok: false, planId, completedAt: today, nextDue: today, onTime: false, error: 'Plan not found' }
  }

  const isMeter = plan.trigger_type === 'meter'
  const currentMeter = plan.meter_unit === 'cycles' ? plan.cycle_count : plan.runtime_hours
  const remaining =
    isMeter && plan.meter_interval != null && plan.meter_last != null
      ? plan.meter_last + plan.meter_interval - currentMeter
      : null

  const onTime = isMeter ? (remaining ?? 0) >= 0 : daysBetween(today, plan.next_due) >= 0
  // Calendar plans roll by their day interval; meter plans re-baseline to the current reading,
  // which is what makes the next due state correct the moment the asset runs again.
  const nextDue = addDays(today, plan.interval_days)

  db.exec('BEGIN')
  try {
    const inserted = db.prepare(
      `INSERT INTO maintenance_history
         (plan_id, asset_id, completed_at, due_at, completed_by, hours, on_time, notes, source, note, photo_path)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      planId,
      plan.asset_id,
      today,
      plan.next_due,
      completedBy,
      plan.est_hours,
      onTime ? 1 : 0,
      null,
      'sim',
      extras.note?.trim() || null,
      extras.photoPath || null
    )
    historyId = Number(inserted.lastInsertRowid)

    if (isMeter) {
      db.prepare('UPDATE pm_plans SET meter_last = ?, last_done = ?, next_due = ? WHERE id = ?').run(
        currentMeter,
        today,
        nextDue,
        planId
      )
    } else {
      db.prepare('UPDATE pm_plans SET last_done = ?, next_due = ? WHERE id = ?').run(today, nextDue, planId)
    }

    db.prepare(
      `INSERT INTO maintenance_events (plan_id, asset_id, kind, at, by_user, reason, detail, source)
       VALUES (?, ?, 'complete', ?, ?, NULL, ?, 'sim')`
    ).run(planId, plan.asset_id, today, completedBy, onTime ? 'on time' : 'late')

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

  // Spares are deducted after the completion is safely committed. Stock that cannot cover the job is
  // refused before anything is written, so a completion never leaves the shelf count wrong.
  const warnings: string[] = []
  if (extras.parts && extras.parts.length > 0) {
    const taken = consumeParts(db, plan.asset_id, historyId, extras.parts, today, completedBy)
    if (!taken.ok) {
      warnings.push(`Completion recorded, but parts were not deducted: ${taken.error}`)
    }
    warnings.push(...taken.warnings)
  }

  return { ok: true, planId, completedAt: today, nextDue, onTime, warnings, historyId: historyId ?? undefined }
}

/**
 * Add detail to a completion that is already recorded: a note, a photo, and the parts used.
 *
 * Documentation is optional and comes *after* the job is safely recorded, so a technician with dirty
 * hands is never blocked from closing a job by a photo prompt.
 */
export function annotateCompletion(
  db: Db,
  historyId: number,
  detail: { note?: string | null; photoPath?: string | null; parts?: { partId: number; qty: number }[] },
  byUser = 'Operator'
): { ok: boolean; error?: string; warnings: string[] } {
  const row = db
    .prepare('SELECT id, asset_id, completed_at, note, photo_path FROM maintenance_history WHERE id = ?')
    .get(historyId) as
    | { id: number; asset_id: number; completed_at: string; note: string | null; photo_path: string | null }
    | undefined
  if (!row) return { ok: false, error: 'That completion no longer exists', warnings: [] }

  const warnings: string[] = []
  try {
    db.prepare('UPDATE maintenance_history SET note = COALESCE(?, note), photo_path = COALESCE(?, photo_path) WHERE id = ?').run(
      detail.note?.trim() || null,
      detail.photoPath || null,
      historyId
    )
    db.prepare(
      `INSERT INTO maintenance_events (plan_id, asset_id, kind, at, by_user, reason, detail, source)
       VALUES ((SELECT plan_id FROM maintenance_history WHERE id = ?), ?, 'complete', ?, ?, ?, ?, 'sim')`
    ).run(historyId, row.asset_id, todayIso(), byUser, 'details added', `history ${historyId}`)
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), warnings }
  }

  if (detail.parts && detail.parts.length > 0) {
    const taken = consumeParts(db, row.asset_id, historyId, detail.parts, row.completed_at, byUser)
    if (!taken.ok) return { ok: false, error: taken.error, warnings }
    warnings.push(...taken.warnings)
  }

  return { ok: true, warnings }
}

/* ------------------------------------------------------------------ the daily worklist */

/**
 * What a technician should actually work on: everything overdue plus everything falling due inside
 * the horizon, ordered by urgency and then by how critical the machine is. The schedule view answers
 * "what exists"; this answers "what do I do now".
 */
export function getToday(db: Db, horizonDays = 7): ScheduleRow[] {
  const criticalityRank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }
  return getSchedule(db)
    .filter((r) => {
      if (r.state === 'overdue') return true
      // "Overdue only" means exactly that, even for usage-based plans with no calendar date.
      if (horizonDays === 0) return false
      if (r.trigger === 'meter') return r.state === 'due-soon'
      return r.daysUntil <= horizonDays
    })
    .sort(
      (a, b) =>
        STATE_RANK[a.state] - STATE_RANK[b.state] ||
        (criticalityRank[a.criticality] ?? 9) - (criticalityRank[b.criticality] ?? 9) ||
        a.daysUntil - b.daysUntil
    )
}

interface PlanRowMinimal {
  id: number
  asset_id: number
  trigger_type: 'calendar' | 'meter'
  next_due: string
  title: string
}

function loadPlan(db: Db, planId: number): PlanRowMinimal | undefined {
  return db
    .prepare('SELECT id, asset_id, trigger_type, next_due, title FROM pm_plans WHERE id = ?')
    .get(planId) as PlanRowMinimal | undefined
}

/**
 * Push a job out by a number of days, with a reason. This is a planning decision, not a lie: the due
 * date really moves and the event trail records who moved it, from what date, and why. Usage-based
 * plans cannot be deferred by date because their trigger is the machine counter, not the calendar.
 */
export function deferPlan(
  db: Db,
  planId: number,
  days: number,
  reason: string,
  byUser = 'Operator'
): PlanActionResult {
  const plan = loadPlan(db, planId)
  if (!plan) return { ok: false, planId, error: 'Plan not found' }
  if (plan.trigger_type === 'meter') {
    return { ok: false, planId, error: 'Usage-based plans cannot be deferred by date' }
  }

  const today = todayIso()
  const nextDue = addDays(today, days)

  db.exec('BEGIN')
  try {
    db.prepare('UPDATE pm_plans SET next_due = ? WHERE id = ?').run(nextDue, planId)
    db.prepare(
      `INSERT INTO maintenance_events (plan_id, asset_id, kind, at, by_user, reason, detail, source)
       VALUES (?, ?, 'defer', ?, ?, ?, ?, 'sim')`
    ).run(planId, plan.asset_id, today, byUser, reason, `${plan.next_due} → ${nextDue}`)
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    return { ok: false, planId, error: err instanceof Error ? err.message : String(err) }
  }

  return { ok: true, planId, nextDue }
}

/**
 * Record that a job was not done. The due date deliberately does not move — the job stays overdue,
 * because pretending otherwise is how a maintenance log becomes fiction.
 */
export function skipPlan(db: Db, planId: number, reason: string, byUser = 'Operator'): PlanActionResult {
  const plan = loadPlan(db, planId)
  if (!plan) return { ok: false, planId, error: 'Plan not found' }

  try {
    db.prepare(
      `INSERT INTO maintenance_events (plan_id, asset_id, kind, at, by_user, reason, detail, source)
       VALUES (?, ?, 'skip', ?, ?, ?, ?, 'sim')`
    ).run(planId, plan.asset_id, todayIso(), byUser, reason, plan.next_due)
  } catch (err) {
    return { ok: false, planId, error: err instanceof Error ? err.message : String(err) }
  }

  return { ok: true, planId, nextDue: plan.next_due }
}

/**
 * Record a counter reading. Meters are cumulative, so a reading lower than the current value is
 * rejected rather than silently accepted — that is almost always a typo, and it would corrupt every
 * usage-based plan on the asset.
 */
export function recordMeterReading(
  db: Db,
  assetId: number,
  hours: number | null,
  cycles: number | null,
  byUser = 'Operator'
): MeterReadingResult {
  const asset = db
    .prepare('SELECT id, tag, runtime_hours, cycle_count FROM assets WHERE id = ?')
    .get(assetId) as { id: number; tag: string; runtime_hours: number; cycle_count: number } | undefined

  if (!asset) {
    return { ok: false, assetTag: '', hours: 0, cycles: 0, plansAffected: 0, error: 'Asset not found' }
  }

  const nextHours = hours ?? asset.runtime_hours
  const nextCycles = cycles ?? asset.cycle_count

  if (nextHours < asset.runtime_hours) {
    return {
      ok: false,
      assetTag: asset.tag,
      hours: asset.runtime_hours,
      cycles: asset.cycle_count,
      plansAffected: 0,
      error: `Hours cannot go backwards (current ${asset.runtime_hours})`
    }
  }
  if (nextCycles < asset.cycle_count) {
    return {
      ok: false,
      assetTag: asset.tag,
      hours: asset.runtime_hours,
      cycles: asset.cycle_count,
      plansAffected: 0,
      error: `Cycles cannot go backwards (current ${asset.cycle_count})`
    }
  }

  const before = new Map(getSchedule(db).filter((p) => p.assetId === assetId).map((p) => [p.planId, p.state]))
  const today = todayIso()

  db.exec('BEGIN')
  try {
    db.prepare('INSERT INTO meter_readings (asset_id, recorded_at, hours, cycles, source) VALUES (?, ?, ?, ?, ?)').run(
      assetId,
      today,
      nextHours,
      nextCycles,
      'sim'
    )
    db.prepare('UPDATE assets SET runtime_hours = ?, cycle_count = ? WHERE id = ?').run(nextHours, nextCycles, assetId)
    db.prepare(
      `INSERT INTO maintenance_events (plan_id, asset_id, kind, at, by_user, reason, detail, source)
       VALUES (NULL, ?, 'meter', ?, ?, NULL, ?, 'sim')`
    ).run(assetId, today, byUser, `${nextHours} h / ${nextCycles} cycles`)
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    return {
      ok: false,
      assetTag: asset.tag,
      hours: asset.runtime_hours,
      cycles: asset.cycle_count,
      plansAffected: 0,
      error: err instanceof Error ? err.message : String(err)
    }
  }

  const after = getSchedule(db).filter((p) => p.assetId === assetId)
  const plansAffected = after.filter((p) => before.get(p.planId) !== p.state).length

  return { ok: true, assetTag: asset.tag, hours: nextHours, cycles: nextCycles, plansAffected }
}
