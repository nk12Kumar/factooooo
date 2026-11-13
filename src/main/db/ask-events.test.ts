import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { askDatabase, looksLikeDataQuestion } from './ask'
import type { Db } from './driver'

/**
 * Questions about the event trail: "why was this deferred?", "what did we skip?".
 *
 * These are the questions the completion history could never answer, so they need their own coverage:
 * an answer that cites a reason, respects the machine scope, and stays out of the way of guide
 * questions that merely start with "why".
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

describe('event trail questions', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('seeds a trail, so the demo plant can answer "why"', () => {
    const n = db.prepare('SELECT COUNT(*) AS n FROM maintenance_events').get() as { n: number }
    expect(n.n).toBeGreaterThan(20)
    const defers = db
      .prepare("SELECT COUNT(*) AS n FROM maintenance_events WHERE kind='defer'")
      .get() as { n: number }
    expect(defers.n).toBeGreaterThan(0)
  })

  it('answers why a job was deferred, with the reason', () => {
    const answer = askDatabase(db, 'why was the job deferred')
    expect(answer.kind).toBe('data')
    expect(answer.title).toMatch(/deferral/i)
    expect(answer.columns).toContain('Reason')
    expect(answer.rows.length).toBeGreaterThan(0)
    // Every deferral row must carry a real reason, not a placeholder.
    const reasonIndex = answer.columns.indexOf('Reason')
    for (const row of answer.rows) expect(row[reasonIndex]).not.toBe('—')
    expect(answer.sql).toContain('maintenance_events')
  })

  it('names the most common reason', () => {
    const answer = askDatabase(db, 'deferrals this year')
    expect(answer.summary).toMatch(/Most common reason: .+ \(\d+×\)/)
  })

  it('scopes to a machine when one is named', () => {
    const withDefer = db
      .prepare(
        "SELECT a.tag FROM maintenance_events e JOIN assets a ON a.id=e.asset_id WHERE e.kind='defer' LIMIT 1"
      )
      .get() as { tag: string }

    const answer = askDatabase(db, `deferrals for ${withDefer.tag} this year`)
    expect(answer.filter).toContain(withDefer.tag)
    expect(answer.rows.length).toBeGreaterThan(0)
    const tagIndex = answer.columns.indexOf('Asset')
    for (const row of answer.rows) expect(row[tagIndex]).toBe(withDefer.tag)
  })

  it('filters to skips when the question is about skips', () => {
    const answer = askDatabase(db, 'skipped jobs in the last 90 days')
    const actionIndex = answer.columns.indexOf('Action')
    expect(actionIndex).toBeGreaterThan(-1)
    for (const row of answer.rows) expect(row[actionIndex]).toBe('skip')
    expect(answer.filter).toMatch(/skip/)
  })

  it('counts instead of listing when asked how many', () => {
    const answer = askDatabase(db, 'how many deferrals this year')
    expect(answer.columns).toEqual(['Events'])
    expect(answer.rows.length).toBe(1)
    expect(typeof answer.rows[0][0]).toBe('number')
  })

  it('leaves a plain "why" question to the guide search', () => {
    const answer = askDatabase(db, 'why is the spindle noisy')
    expect(answer.kind).toBe('none')
    expect(looksLikeDataQuestion('why is the spindle noisy')).toBe(false)
  })

  it('recognises trail questions as records questions, not guide questions', () => {
    expect(looksLikeDataQuestion('why was the ram guide deferred')).toBe(true)
    expect(looksLikeDataQuestion('what did we skip last month')).toBe(true)
    expect(looksLikeDataQuestion('spindle vibration procedure')).toBe(false)
  })
})
