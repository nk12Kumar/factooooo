import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { monthlyReport } from './report'
import { listTasks } from './tasks'
import type { Db } from './driver'

/**
 * Technician workload in the monthly report.
 *
 * The report is the thing a manager acts on, so it has to add up: the per-person lines must sum to the
 * month's own totals, unassigned work must be visible rather than absorbed into somebody's line, and a
 * completion must be counted on the person who has the job now.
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

const monthOfMostWork = (db: Db) => {
  const tasks = listTasks(db)
  const counts = new Map<string, number>()
  for (const t of tasks) {
    const key = t.plannedEnd.slice(0, 7)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
  const [y, m] = best.split('-').map(Number)
  return { year: y, month: m - 1 }
}

describe('technician workload', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('adds up to the month it belongs to', () => {
    const { year, month } = monthOfMostWork(db)
    const report = monthlyReport(db, year, month)

    const total = report.technicians.reduce((s, t) => s + t.total, 0)
    const completed = report.technicians.reduce((s, t) => s + t.completed, 0)
    const open = report.technicians.reduce((s, t) => s + t.open, 0)
    const overdue = report.technicians.reduce((s, t) => s + t.overdue, 0)

    expect(total).toBe(report.total)
    expect(completed).toBe(report.completed)
    expect(open).toBe(report.total - report.completed)
    expect(overdue).toBe(report.overdue)
  })

  it('counts on-time finishes per person against the month total', () => {
    const { year, month } = monthOfMostWork(db)
    const report = monthlyReport(db, year, month)
    const onTime = report.technicians.reduce((s, t) => s + t.onTime, 0)
    expect(onTime).toBe(report.onTime)
  })

  it('lists the heaviest workload first', () => {
    const { year, month } = monthOfMostWork(db)
    const report = monthlyReport(db, year, month)
    const totals = report.technicians.map((t) => t.total)
    expect([...totals].sort((a, b) => b - a)).toEqual(totals)
  })

  it('shows unassigned work as its own line, not folded into a person', () => {
    const { year, month } = monthOfMostWork(db)
    // put one job of that month on nobody
    const report = monthlyReport(db, year, month)
    const target = report.tasks.find((t) => t.technicianId)!
    db.prepare('UPDATE tasks SET technician_id = NULL WHERE id = ?').run(target.id)

    const after = monthlyReport(db, year, month)
    const unassigned = after.technicians.find((t) => t.name === 'Unassigned')
    expect(unassigned).toBeDefined()
    expect(unassigned!.total).toBeGreaterThanOrEqual(1)
    expect(after.technicians.reduce((s, t) => s + t.total, 0)).toBe(after.total)
  })

  it('gives every line percentages that make sense', () => {
    const { year, month } = monthOfMostWork(db)
    const report = monthlyReport(db, year, month)
    for (const t of report.technicians) {
      expect(t.completionPct).toBeGreaterThanOrEqual(0)
      expect(t.completionPct).toBeLessThanOrEqual(100)
      if (t.completed === t.total) expect(t.completionPct).toBe(100)
    }
  })

  it('is empty rather than broken for a month with no work', () => {
    const report = monthlyReport(db, 1999, 0)
    expect(report.total).toBe(0)
    expect(report.technicians).toEqual([])
  })
})
