import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import {
  deferPlan,
  getAssets,
  getSchedule,
  getToday,
  recordMeterReading,
  skipPlan
} from './maintenance'
import type { Db } from './driver'

/**
 * Tests for the daily worklist: the three ways a job can be resolved, and counter readings.
 *
 * These matter more than most because they decide whether the maintenance record is true. A defer
 * must actually move the date and leave a trail; a skip must NOT move anything; a reading must not be
 * allowed to go backwards.
 */

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void
    prepare(sql: string): { get(...p: unknown[]): unknown; all(...p: unknown[]): unknown[]; run(...p: unknown[]): unknown }
    close(): void
  }
}

function freshDb(): Db {
  const raw = new DatabaseSync(':memory:')
  const db: Db = {
    exec: (sql) => raw.exec(sql),
    prepare: (sql) => raw.prepare(sql) as never,
    close: () => raw.close()
  }
  migrate(db)
  seedDemoData(db)
  return db
}

function events(db: Db, planId?: number) {
  const sql = planId
    ? 'SELECT kind, by_user, reason, detail FROM maintenance_events WHERE plan_id = ? ORDER BY id'
    : 'SELECT kind, by_user, reason, detail FROM maintenance_events ORDER BY id'
  return (planId ? db.prepare(sql).all(planId) : db.prepare(sql).all()) as {
    kind: string
    by_user: string
    reason: string | null
    detail: string | null
  }[]
}

describe('today worklist', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('contains only overdue jobs and jobs inside the horizon', () => {
    const today = getToday(db, 7)
    expect(today.length).toBeGreaterThan(0)
    for (const row of today) {
      const inside = row.state === 'overdue' || (row.trigger === 'calendar' ? row.daysUntil <= 7 : row.state === 'due-soon')
      expect(inside, `${row.assetTag} ${row.title} should not be on the 7-day list`).toBe(true)
    }
  })

  it('orders by urgency before criticality', () => {
    const today = getToday(db, 30)
    const rank = { overdue: 0, 'due-soon': 1, scheduled: 2 } as Record<string, number>
    for (let i = 1; i < today.length; i++) {
      expect(rank[today[i].state]).toBeGreaterThanOrEqual(rank[today[i - 1].state])
    }
    expect(today[0].state).toBe('overdue')
  })

  it('grows with the horizon', () => {
    expect(getToday(db, 30).length).toBeGreaterThanOrEqual(getToday(db, 7).length)
    expect(getToday(db, 0).every((r) => r.state === 'overdue')).toBe(true)
  })
})

describe('defer', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('moves the due date and records who moved it and why', () => {
    const plan = getSchedule(db).find((p) => p.trigger === 'calendar' && p.state === 'overdue')!
    expect(plan).toBeDefined()

    const res = deferPlan(db, plan.planId, 14, 'Waiting for spare part', 'Neeraj')
    expect(res.ok).toBe(true)
    expect(res.nextDue).not.toBe(plan.nextDue)

    const after = getSchedule(db).find((p) => p.planId === plan.planId)!
    expect(after.nextDue).toBe(res.nextDue)
    expect(after.state).not.toBe('overdue')

    const trail = events(db, plan.planId)
    expect(trail.at(-1)).toMatchObject({
      kind: 'defer',
      by_user: 'Neeraj',
      reason: 'Waiting for spare part'
    })
    expect(trail.at(-1)!.detail).toContain(plan.nextDue)
  })

  it('refuses usage-based plans, whose trigger is the counter not the calendar', () => {
    const meterPlan = getSchedule(db).find((p) => p.trigger === 'meter')!
    const res = deferPlan(db, meterPlan.planId, 7, 'Machine busy')
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/usage-based/i)
    expect(events(db, meterPlan.planId).some((e) => e.kind === 'defer')).toBe(false)
  })

  it('rejects a plan that does not exist', () => {
    expect(deferPlan(db, 999_999, 7, 'test').ok).toBe(false)
  })
})

describe('skip', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('records the skip but leaves the job overdue', () => {
    const plan = getSchedule(db).find((p) => p.trigger === 'calendar' && p.state === 'overdue')!
    const res = skipPlan(db, plan.planId, 'Access blocked', 'Neeraj')
    expect(res.ok).toBe(true)

    const after = getSchedule(db).find((p) => p.planId === plan.planId)!
    expect(after.nextDue).toBe(plan.nextDue)
    expect(after.state).toBe('overdue')
    expect(events(db, plan.planId).at(-1)).toMatchObject({ kind: 'skip', reason: 'Access blocked' })
  })
})

describe('meter readings', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('stores a reading, updates the asset and can push a usage plan overdue', () => {
    // A plan that is not already overdue, so the state change is caused by the reading.
    const plan = getSchedule(db).find((p) => p.trigger === 'meter' && p.state !== 'overdue')!
    expect(plan).toBeDefined()
    const asset = getAssets(db).find((a) => a.id === plan.assetId)!
    const interval = plan.meterInterval ?? 0
    const byHours = plan.meterUnit !== 'cycles'

    const hours = byHours ? asset.runtimeHours + interval + 1 : asset.runtimeHours + 5
    const cycles = byHours ? asset.cycleCount : asset.cycleCount + interval + 1
    const res = recordMeterReading(db, asset.id, hours, cycles, 'Neeraj')

    expect(res.ok).toBe(true)
    expect(res.assetTag).toBe(asset.tag)
    expect(res.plansAffected).toBeGreaterThan(0)

    const updated = getAssets(db).find((a) => a.id === asset.id)!
    expect(updated.cycleCount).toBe(cycles)
    expect(updated.runtimeHours).toBe(hours)

    const after = getSchedule(db).find((p) => p.planId === plan.planId)!
    expect(after.state).toBe('overdue')

    const reading = db
      .prepare('SELECT hours, cycles FROM meter_readings WHERE asset_id = ? ORDER BY id DESC LIMIT 1')
      .get(asset.id) as { hours: number; cycles: number }
    expect(reading.cycles).toBe(cycles)

    expect(events(db).some((e) => e.kind === 'meter' && e.by_user === 'Neeraj')).toBe(true)
  })

  it('refuses a reading that goes backwards instead of silently corrupting the asset', () => {
    const asset = getAssets(db)[0]
    const res = recordMeterReading(db, asset.id, asset.runtimeHours - 10, asset.cycleCount)
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/cannot go backwards/i)

    const unchanged = getAssets(db).find((a) => a.id === asset.id)!
    expect(unchanged.runtimeHours).toBe(asset.runtimeHours)
  })

  it('accepts an unchanged reading and allows updating one counter at a time', () => {
    const asset = getAssets(db).find((a) => a.cycleCount > 0)!
    const res = recordMeterReading(db, asset.id, null, asset.cycleCount + 50)
    expect(res.ok).toBe(true)
    expect(res.hours).toBe(asset.runtimeHours)
    expect(res.cycles).toBe(asset.cycleCount + 50)
  })

  it('rejects an unknown asset', () => {
    expect(recordMeterReading(db, 999_999, 1, 1).ok).toBe(false)
  })
})
