import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from '../db/schema'
import { seedDemoData } from '../db/seed'
import { getSummary, getToday } from '../db/maintenance'
import { buildTodaySheet, sheetDate } from './today-sheet'
import type { Db } from '../db/driver'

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

describe('shift sheet', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('names the technician and the date', () => {
    const html = buildTodaySheet({
      rows: getToday(db, 7),
      summary: getSummary(db),
      technician: 'Neeraj',
      horizon: 7
    })
    expect(html).toContain('Neeraj')
    expect(html).toContain('Shift sheet')
    expect(html).toContain('overdue plus the next 7 days')
  })

  it('lists the jobs on the sheet, with the overdue ones marked', () => {
    const rows = getToday(db, 7)
    const html = buildTodaySheet({ rows, summary: getSummary(db), technician: 'Ravi', horizon: 7 })
    for (const row of rows.slice(0, 5)) expect(html).toContain(row.assetTag)
    expect(html).toContain('OVERDUE')
    expect(html).toContain('class="over"')
  })

  it('escapes text rather than injecting it into the printed document', () => {
    const rows = getToday(db, 7)
    if (rows.length > 0) {
      rows[0] = { ...rows[0], title: '<script>alert(1)</script> & "quoted"' }
    }
    const html = buildTodaySheet({ rows, summary: getSummary(db), technician: 'x', horizon: 7 })
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('says plainly when there is nothing to do, instead of printing an empty table', () => {
    const html = buildTodaySheet({ rows: [], summary: getSummary(db), technician: 'x', horizon: 0 })
    expect(html).toContain('Nothing due in this window')
    expect(html).toContain('overdue work only')
  })

  it('formats dates the way a sheet reads', () => {
    expect(sheetDate('2026-11-13')).toBe('13 Nov 2026')
    expect(sheetDate('nonsense')).toBe('nonsense')
  })
})
