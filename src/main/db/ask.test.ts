import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { askDatabase, looksLikeDataQuestion } from './ask'
import type { Db } from './driver'

/** The question engine must answer from real rows, quickly and deterministically. */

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

describe('askDatabase', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('answers an overdue question from rows and discloses the filter', () => {
    const answer = askDatabase(db, 'which jobs are overdue')
    expect(answer.kind).toBe('data')
    expect(answer.rows.length).toBeGreaterThan(0)
    expect(answer.filter).toMatch(/overdue/i)
    expect(answer.columns.length).toBeGreaterThan(2)
  })

  it('answers a machine-scoped history question', () => {
    const answer = askDatabase(db, 'history for CNC-01 last month')
    expect(answer.kind).toBe('data')
    expect(answer.filter).toContain('CNC-01')
    expect(answer.title).toMatch(/CNC-01|completion/i)
  })

  it('returns a count when the question asks how many', () => {
    const answer = askDatabase(db, 'how many jobs are overdue')
    expect(answer.kind).toBe('data')
    expect(answer.columns).toEqual(['Overdue'])
    expect(typeof answer.rows[0][0]).toBe('number')
  })

  it('computes compliance as a percentage over a window', () => {
    const answer = askDatabase(db, 'what is our on-time compliance')
    expect(answer.kind).toBe('data')
    expect(answer.rows[0][4]).toMatch(/%$/)
  })

  it('scopes to an asset passed in by the caller', () => {
    const answer = askDatabase(db, 'history', 'PRS-01')
    expect(answer.filter).toContain('PRS-01')
  })

  it('describes one machine when asked about it', () => {
    const answer = askDatabase(db, 'status of the compressor')
    expect(answer.kind).toBe('data')
    expect(answer.title).toContain('CMP-01')
    expect(answer.rows.length).toBeGreaterThan(0)
  })

  it('returns nothing for a question that is not about records', () => {
    expect(askDatabase(db, 'hello there friend').kind).toBe('none')
  })

  it('never returns SQL that interpolates unvalidated text into the statement', () => {
    const answer = askDatabase(db, "history for CNC-01'; DROP TABLE assets; --")
    expect(answer.kind).toBe('data')
    // the injected text must not survive into a statement that runs
    expect(answer.sql).not.toContain('DROP TABLE')
    expect(() => askDatabase(db, 'which jobs are overdue')).not.toThrow()
  })

  it('classifies record questions as such for the router', () => {
    expect(looksLikeDataQuestion('which jobs are overdue')).toBe(true)
    expect(looksLikeDataQuestion('history for cnc-01')).toBe(true)
    expect(looksLikeDataQuestion('how do I grease the ram')).toBe(false)
  })
})
