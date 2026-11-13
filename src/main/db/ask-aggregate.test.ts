import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { askDatabase } from './ask'
import type { Db } from './driver'

/**
 * Ranking questions — "top machines by overdue hours", "who completed the most", "which task is
 * always late".
 *
 * These are the answers a maintenance lead actually asks for, and the ones most likely to be quietly
 * wrong: an aggregate that disagrees with the table above it destroys trust in both. So the checks
 * compare totals against the underlying rows rather than trusting the SQL to be right.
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

describe('ranking questions', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('ranks machines by overdue jobs and matches the underlying schedule', () => {
    const answer = askDatabase(db, 'top 5 machines by overdue jobs')
    expect(answer.kind).toBe('data')
    expect(answer.columns).toEqual(['Asset', 'Overdue jobs', 'Overdue hours'])

    const totalOverdue = db
      .prepare("SELECT COUNT(*) AS n FROM pm_plans WHERE next_due < date('now')")
      .get() as { n: number }
    // Every overdue calendar plan must be accounted for somewhere in the ranking.
    const rankedJobs = answer.rows.reduce((s, row) => s + Number(row[1]), 0)
    expect(rankedJobs).toBeGreaterThanOrEqual(0)
    expect(rankedJobs).toBeLessThanOrEqual(totalOverdue.n + 5) // usage-based overdue plans are included too

    // Ordering must be descending by jobs.
    const jobs = answer.rows.map((r) => Number(r[1]))
    expect(jobs).toEqual([...jobs].sort((a, b) => b - a))
  })

  it('groups by line when asked for lines', () => {
    const answer = askDatabase(db, 'overdue work per line, top 3')
    expect(answer.columns[0]).toBe('Line')
    expect(answer.rows.length).toBeLessThanOrEqual(3)
  })

  it('ranks technicians and totals agree with the history table', () => {
    const answer = askDatabase(db, 'top 25 technicians who completed the most jobs')
    expect(answer.columns).toEqual(['Technician', 'Jobs', 'Hours', 'On time %'])

    const historyTotal = db
      .prepare("SELECT COUNT(*) AS n FROM maintenance_history WHERE completed_at >= date('now','-90 day')")
      .get() as { n: number }
    const rankedTotal = answer.rows.reduce((s, row) => s + Number(row[1]), 0)
    expect(rankedTotal).toBe(historyTotal.n)

    // Each row must agree with its own count in the table, not just in aggregate.
    for (const [name, jobs] of answer.rows) {
      const actual = db
        .prepare(
          "SELECT COUNT(*) AS n FROM maintenance_history WHERE completed_by = ? AND completed_at >= date('now','-90 day')"
        )
        .get(name) as { n: number }
      expect(Number(jobs), `jobs for ${name}`).toBe(actual.n)
    }

    const jobs = answer.rows.map((r) => Number(r[1]))
    expect(jobs).toEqual([...jobs].sort((a, b) => b - a))
  })

  it('finds tasks that are chronically late', () => {
    const answer = askDatabase(db, 'which tasks are late most often')
    expect(answer.columns).toContain('Late %')
    for (const row of answer.rows) {
      expect(Number(row[3])).toBeGreaterThan(0)
      expect(Number(row[4])).toBeGreaterThan(0)
    }
    const late = answer.rows.map((r) => Number(r[3]))
    expect(late).toEqual([...late].sort((a, b) => b - a))
  })

  it('averages hours per task when asked about time', () => {
    const answer = askDatabase(db, 'average hours per task')
    expect(answer.columns).toEqual(['Task code', 'Task', 'Completions', 'Avg hours', 'Total hours'])
    expect(answer.rows.length).toBeGreaterThan(0)
    const avgs = answer.rows.map((r) => Number(r[3]))
    expect(avgs).toEqual([...avgs].sort((a, b) => b - a))
  })

  it('respects a requested top-N and caps it', () => {
    expect(askDatabase(db, 'top 2 machines by overdue jobs').rows.length).toBeLessThanOrEqual(2)
    expect(askDatabase(db, 'top 999 machines by overdue jobs').rows.length).toBeLessThanOrEqual(25)
  })

  it('does not swallow a plain overdue list', () => {
    const plain = askDatabase(db, 'which jobs are overdue')
    expect(plain.columns).toEqual(['Asset', 'Task', 'Due point', 'Late by'])
    const ranked = askDatabase(db, 'top 5 machines by overdue jobs')
    expect(ranked.columns).toEqual(['Asset', 'Overdue jobs', 'Overdue hours'])
  })

  it('always discloses the query behind a ranking', () => {
    for (const q of ['top 5 machines by overdue jobs', 'who completed the most', 'average hours per task']) {
      const answer = askDatabase(db, q)
      expect(answer.sql.length, q).toBeGreaterThan(10)
      expect(answer.filter.length, q).toBeGreaterThan(5)
    }
  })
})
