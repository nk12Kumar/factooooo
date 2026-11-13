import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { listTasks, listMachines, saveTask } from './tasks'
import { search } from './search'
import type { Db } from './driver'

/**
 * Ctrl+K search.
 *
 * Two properties matter more than the ranking itself:
 *
 * 1. A machine typed as "cnc 02", "CNC-02" or "cnc02" is the same machine.
 * 2. A question ("what is overdue") returns exactly the rows the Tasks screen marks as late — not a
 *    similar-looking set. A search that disagrees with the screen teaches people not to trust either.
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

describe('search over work orders', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('finds a machine however the tag is typed', () => {
    const first = listMachines(db)[0]
    const spellings = [first.code, first.code.toLowerCase(), first.code.replace('-', ' '), first.code.replace('-', '')]
    for (const spelling of spellings) {
      const result = search(db, spelling)
      const machine = result.hits.find((h) => h.kind === 'machine' && h.label.startsWith(first.code))
      expect(machine, `typing "${spelling}" should find ${first.code}`).toBeTruthy()
    }
  })

  it('puts an exact machine code above everything else', () => {
    const first = listMachines(db)[0]
    const result = search(db, first.code)
    expect(result.hits[0].kind).toBe('machine')
    expect(result.hits[0].label.startsWith(first.code)).toBe(true)
  })

  it('finds tasks by title, technician and category', () => {
    const task = listTasks(db)[0]
    expect(search(db, task.title.split(' ')[0]).hits.length).toBeGreaterThan(0)
    if (task.technicianName) {
      const byPerson = search(db, task.technicianName)
      expect(byPerson.hits.some((h) => h.kind === 'task')).toBe(true)
    }
    if (task.categoryName) {
      const byCategory = search(db, task.categoryName)
      expect(byCategory.hits.length).toBeGreaterThan(0)
    }
  })

  it('says why each row matched', () => {
    const result = search(db, listMachines(db)[0].code)
    for (const hit of result.hits.slice(0, 5)) {
      expect(hit.reason.length).toBeGreaterThan(0)
    }
  })

  it('answers "what is overdue" with exactly the late jobs the screen shows', () => {
    const expected = listTasks(db).filter((t) => t.overdue)
    const answer = search(db, 'which jobs are overdue')
    expect(answer.answered).toBe(true)
    expect(answer.hits.length).toBe(expected.length)
    expect(answer.hits.every((h) => h.task?.overdue)).toBe(true)
    expect(answer.filter).toMatch(/late jobs/i)
    expect(answer.reading).toContain(String(expected.length))
  })

  it('answers "what is delayed" from recorded reasons', () => {
    const expected = listTasks(db).filter((t) => t.status === 'delayed' || Boolean(t.delayReason))
    const answer = search(db, 'what is delayed')
    expect(answer.answered).toBe(true)
    expect(answer.hits.length).toBe(expected.length)
  })

  it('agrees with the screen after the data changes', () => {
    const task = listTasks(db).find((t) => !t.overdue && t.status !== 'completed')!
    // make it late by moving its planned finish into the past
    saveTask(db, {
      id: task.id,
      machineId: task.machineId,
      title: task.title,
      plannedStart: '2026-01-02',
      plannedEnd: '2026-01-03',
      priority: task.priority,
      status: 'in_progress',
      progress: 20
    })
    const lateNow = listTasks(db).filter((t) => t.overdue)
    const answer = search(db, 'overdue')
    expect(answer.hits.length).toBe(lateNow.length)
  })

  it('finds nothing, rather than something plausible, for junk', () => {
    const answer = search(db, 'zzzzzz-not-a-thing')
    expect(answer.hits).toEqual([])
    expect(answer.answered).toBe(false)
  })

  it('reports an empty query as empty rather than listing everything', () => {
    const answer = search(db, '   ')
    expect(answer.hits).toEqual([])
    expect(answer.filter).toMatch(/nothing typed/i)
  })

  it('does not blow up on a very long query', () => {
    const answer = search(db, 'a'.repeat(500))
    expect(Array.isArray(answer.hits)).toBe(true)
  })

  it('is not confused by SQL in the query', () => {
    const answer = search(db, "'; DROP TABLE tasks; --")
    expect(Array.isArray(answer.hits)).toBe(true)
    expect(listTasks(db).length).toBeGreaterThan(0)
  })
})
