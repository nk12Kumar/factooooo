import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { listTasks } from './tasks'
import type { Db } from './driver'

/**
 * Sorting and date filtering on the task list.
 *
 * The things worth proving: an unknown column is ignored rather than handed to the database, descending
 * really is the reverse of ascending, unassigned jobs sort last rather than first, and a date range
 * includes both of its ends.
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

const sorted = (list: number[]): boolean => list.every((v, i) => i === 0 || list[i - 1] <= v)

describe('sorting the task list', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('sorts by due date, both ways', () => {
    const asc = listTasks(db, { sortBy: 'due', sortDir: 'asc' }).map((t) => t.plannedEnd)
    const desc = listTasks(db, { sortBy: 'due', sortDir: 'desc' }).map((t) => t.plannedEnd)
    expect([...asc].sort()).toEqual(asc)
    expect(desc).toEqual([...asc].reverse())
  })

  it('sorts by machine code', () => {
    const codes = listTasks(db, { sortBy: 'machine' }).map((t) => t.machineCode)
    expect([...codes].sort()).toEqual(codes)
  })

  it('sorts by title regardless of case', () => {
    const titles = listTasks(db, { sortBy: 'title' }).map((t) => t.title.toLowerCase())
    expect([...titles].sort()).toEqual(titles)
  })

  it('puts high priority first when sorting by priority', () => {
    const list = listTasks(db, { sortBy: 'priority' })
    const rank = (p: string) => (p === 'high' ? 0 : p === 'medium' ? 1 : 2)
    const ranks = list.map((t) => rank(t.priority))
    expect(sorted(ranks)).toBe(true)
  })

  it('sorts unassigned jobs last, not first', () => {
    const list = listTasks(db, { sortBy: 'technician' })
    const names = list.map((t) => t.technicianName ?? 'unassigned')
    const firstUnassigned = names.indexOf('unassigned')
    if (firstUnassigned !== -1) {
      // everything after the first unassigned one must also be unassigned
      expect(names.slice(firstUnassigned).every((n) => n === 'unassigned')).toBe(true)
    }
  })

  it('sorts by progress', () => {
    const values = listTasks(db, { sortBy: 'progress' }).map((t) => t.progress)
    expect(sorted(values)).toBe(true)
  })

  it('ignores a column it does not recognise instead of passing it through', () => {
    const fallback = listTasks(db).map((t) => t.id)
    const hostile = listTasks(db, { sortBy: 'id; DROP TABLE tasks' }).map((t) => t.id)
    expect(hostile).toEqual(fallback)
    expect(listTasks(db).length).toBeGreaterThan(0)
  })

  it('keeps the urgency order when nothing is chosen', () => {
    const list = listTasks(db)
    const rank = (s: string) =>
      s === 'delayed' ? 0 : s === 'in_progress' ? 1 : s === 'not_started' ? 2 : 3
    expect(sorted(list.map((t) => rank(t.status)))).toBe(true)
  })
})

describe('date range on the task list', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('includes both ends of the range', () => {
    const all = listTasks(db)
    const target = all[Math.floor(all.length / 2)]
    const only = listTasks(db, { from: target.plannedStart, to: target.plannedEnd })
    expect(only.some((t) => t.id === target.id)).toBe(true)
  })

  it('returns nothing for an impossible range', () => {
    const only = listTasks(db, { from: '2030-01-01', to: '2030-01-02' })
    expect(only).toEqual([])
  })

  it('combines a range with a technician filter', () => {
    const someone = listTasks(db).find((t) => t.technicianId)!
    const list = listTasks(db, {
      technicianId: someone.technicianId,
      from: '2000-01-01',
      to: '2100-01-01'
    })
    expect(list.length).toBeGreaterThan(0)
    expect(list.every((t) => t.technicianId === someone.technicianId)).toBe(true)
  })
})
