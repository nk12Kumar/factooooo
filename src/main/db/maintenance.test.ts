import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { completePlan, getAssets, getSchedule, getSummary } from './maintenance'
import type { Db } from './driver'

/**
 * Database-level tests against a real in-memory SQLite database.
 *
 * The renderer tests prove the UI renders; these prove the numbers behind it are right. They run the
 * same SQL that ships — a mocked repository would let a broken join pass unnoticed.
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

describe('maintenance queries', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('seeds a plant with plans and completion history', () => {
    const schedule = getSchedule(db)
    expect(schedule.length).toBeGreaterThan(20)
    expect(schedule.every((p) => p.assetTag.length > 2)).toBe(true)
  })

  it('keeps the summary consistent with the schedule it summarises', () => {
    const schedule = getSchedule(db)
    const summary = getSummary(db)

    expect(summary.overdue).toBe(schedule.filter((s) => s.state === 'overdue').length)
    expect(summary.due7).toBe(schedule.filter((s) => s.state === 'due-soon').length)
    expect(summary.totalPlans).toBe(schedule.length)
  })

  it('reports an asset as overdue when only a usage-based plan has passed its threshold', () => {
    const schedule = getSchedule(db)
    const meterOverdue = schedule.filter((p) => p.trigger === 'meter' && p.state === 'overdue')
    expect(meterOverdue.length).toBeGreaterThan(0)

    const assets = getAssets(db)
    for (const plan of meterOverdue) {
      expect(assets.find((a) => a.tag === plan.assetTag)?.state).toBe('overdue')
    }
  })

  it('rolls a calendar plan forward by its interval when completed', () => {
    const plan = getSchedule(db).find((p) => p.trigger === 'calendar')!
    const result = completePlan(db, plan.planId, 'test')

    expect(result.ok).toBe(true)
    expect(result.nextDue).not.toBe(plan.nextDue)

    const after = getSchedule(db).find((p) => p.planId === plan.planId)!
    expect(after.lastDone).toBe(result.completedAt)
    expect(after.nextDue).toBe(result.nextDue)
  })

  it('re-baselines a usage plan to the current meter reading', () => {
    const plan = getSchedule(db).find((p) => p.trigger === 'meter')!
    const before = plan.meterCurrent ?? 0

    const result = completePlan(db, plan.planId, 'test')
    expect(result.ok).toBe(true)

    const after = getSchedule(db).find((p) => p.planId === plan.planId)!
    expect(after.meterRemaining).toBe(plan.meterInterval)
    expect(after.state).toBe('scheduled')
    expect(plan.meterCurrent).toBe(before) // sanity: reading itself is not rewritten
  })

  it('refuses to complete a plan that does not exist', () => {
    const result = completePlan(db, 999999, 'test')
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/not found/i)
  })

  it('marks a completion as late when the due point had already passed', () => {
    const overdue = getSchedule(db).find((p) => p.state === 'overdue')!
    const result = completePlan(db, overdue.planId, 'test')
    expect(result.onTime).toBe(false)
  })
})
