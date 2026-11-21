import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { getTask, listTasks, listMachines, saveTask } from './tasks'
import { addMonths, nextOccurrence } from '../lib/dates'
import type { Db } from './driver'
import type { TaskInput } from '../../shared/types'

/**
 * Repeating work orders.
 *
 * Three properties matter, and each of them is a way this feature goes wrong in real plants:
 *
 * 1. Completing a repeating job schedules exactly one follow-on — not zero, not two.
 * 2. The follow-on is scheduled from the *planned* dates, so a job finished three weeks late does not
 *    drag every future occurrence three weeks late with it.
 * 3. Nothing about the finished job leaks into the next one: no completion date, no remarks, no photo,
 *    no progress. A fresh job that already looks half-done is how a record stops being trusted.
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

const base = (over: Partial<TaskInput> = {}): TaskInput => ({
  machineId: 1,
  title: 'Inspect guard interlocks',
  plannedStart: '2026-11-02',
  plannedEnd: '2026-11-04',
  priority: 'medium',
  status: 'in_progress',
  progress: 20,
  ...over
})

const complete = (id: number, over: Partial<TaskInput> = {}) =>
  base({ id, status: 'completed', progress: 100, actualEnd: '2026-11-04', ...over })

describe('date arithmetic for repeats', () => {
  it('adds months without drifting past a short month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2026-03-31', 3)).toBe('2026-06-30')
    expect(addMonths('2026-11-15', 12)).toBe('2027-11-15')
  })

  it('keeps the length of the job when it repeats', () => {
    expect(nextOccurrence('weekly', null, '2026-11-02', '2026-11-04')).toEqual({
      start: '2026-11-09',
      end: '2026-11-11'
    })
    expect(nextOccurrence('monthly', null, '2026-01-31', '2026-02-02')).toEqual({
      start: '2026-02-28',
      end: '2026-03-02'
    })
  })

  it('refuses to invent a repeat with no interval', () => {
    expect(nextOccurrence('days', 0, '2026-11-02', '2026-11-04')).toBeNull()
    expect(nextOccurrence('none', null, '2026-11-02', '2026-11-04')).toBeNull()
  })
})

describe('a job that repeats', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('schedules the next occurrence when it is completed', () => {
    const saved = saveTask(db, base({ recurrence: 'weekly' }))
    expect(saved.ok).toBe(true)

    const before = listTasks(db).length
    const done = saveTask(db, complete(saved.task!.id, { recurrence: 'weekly' }))

    expect(done.ok).toBe(true)
    expect(done.nextDue).toBe('2026-11-09')
    expect(listTasks(db).length).toBe(before + 1)

    const follow = listTasks(db).find((t) => t.recurrenceOf === saved.task!.id)!
    expect(follow).toBeDefined()
    expect(follow.status).toBe('not_started')
    expect(follow.plannedStart).toBe('2026-11-09')
    expect(follow.plannedEnd).toBe('2026-11-11')
    expect(follow.recurrence).toBe('weekly')
  })

  it('does not schedule a second one when the completed job is saved again', () => {
    const saved = saveTask(db, base({ recurrence: 'weekly' }))
    saveTask(db, complete(saved.task!.id, { recurrence: 'weekly' }))
    const count = listTasks(db).length

    // reopening and re-completing the same job must not double the plant's work
    saveTask(db, base({ id: saved.task!.id, status: 'in_progress', progress: 40, recurrence: 'weekly' }))
    saveTask(db, complete(saved.task!.id, { recurrence: 'weekly' }))

    expect(listTasks(db).length).toBe(count)
    expect(listTasks(db).filter((t) => t.recurrenceOf === saved.task!.id).length).toBe(1)
  })

  it('schedules from the planned dates, not from the day it was closed', () => {
    const saved = saveTask(db, base({ recurrence: 'monthly' }))
    // completed two months late: the next one is still due one month after the planned dates
    const done = saveTask(
      db,
      complete(saved.task!.id, { recurrence: 'monthly', actualEnd: '2027-01-15' })
    )
    expect(done.nextDue).toBe('2026-12-02')
  })

  it('gives the follow-on none of the finished job’s history', () => {
    const saved = saveTask(
      db,
      base({
        recurrence: 'weekly',
        photoPath: null,
        remarks: 'found worn belt',
        parts: [{ partId: 1, qty: 1 }]
      })
    )
    saveTask(
      db,
      complete(saved.task!.id, {
        recurrence: 'weekly',
        remarks: 'found worn belt',
        parts: [{ partId: 1, qty: 1 }]
      })
    )

    const follow = listTasks(db).find((t) => t.recurrenceOf === saved.task!.id)!
    expect(follow.actualStart).toBeNull()
    expect(follow.actualEnd).toBeNull()
    expect(follow.remarks).toBeNull()
    expect(follow.delayReason).toBeNull()
    expect(follow.photoPath).toBeNull()
    expect(follow.progress).toBe(0)
    // but it does carry what the job needs: same machine, same instruction, same parts
    expect(follow.machineId).toBe(saved.task!.machineId)
    expect(follow.title).toBe('Inspect guard interlocks')
    expect(follow.parts.length).toBe(1)
  })

  it('schedules nothing for a job that does not repeat', () => {
    const saved = saveTask(db, base())
    const before = listTasks(db).length
    const done = saveTask(db, complete(saved.task!.id))
    expect(done.nextDue).toBeNull()
    expect(listTasks(db).length).toBe(before)
  })

  it('refuses a custom repeat with no interval', () => {
    const res = saveTask(db, base({ recurrence: 'days', recurrenceDays: 0 }))
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/days/i)
  })

  it('accepts a custom interval and uses it', () => {
    const saved = saveTask(db, base({ recurrence: 'days', recurrenceDays: 30 }))
    const done = saveTask(
      db,
      complete(saved.task!.id, { recurrence: 'days', recurrenceDays: 30 })
    )
    expect(done.nextDue).toBe('2026-12-02')
  })

  it('keeps the chain going: the follow-on repeats in turn', () => {
    const first = saveTask(db, base({ recurrence: 'weekly' }))
    saveTask(db, complete(first.task!.id, { recurrence: 'weekly' }))
    const second = listTasks(db).find((t) => t.recurrenceOf === first.task!.id)!

    const done = saveTask(
      db,
      complete(second.id, { recurrence: 'weekly', plannedStart: second.plannedStart, plannedEnd: second.plannedEnd })
    )
    expect(done.nextDue).toBe('2026-11-16')
    const third = listTasks(db).find((t) => t.recurrenceOf === second.id)!
    expect(third.plannedStart).toBe('2026-11-16')
  })

  it('remembers the recurrence on the row so the list can show it', () => {
    const saved = saveTask(db, base({ recurrence: 'quarterly' }))
    const stored = getTask(db, saved.task!.id)!
    expect(stored.recurrence).toBe('quarterly')
    expect(stored.recurrenceDays).toBeNull()
  })

  it('works from a machine that exists, and the follow-on points at the same one', () => {
    const machine = listMachines(db)[1]
    const saved = saveTask(db, base({ machineId: machine.id, recurrence: 'monthly' }))
    saveTask(db, complete(saved.task!.id, { machineId: machine.id, recurrence: 'monthly' }))
    const follow = listTasks(db).find((t) => t.recurrenceOf === saved.task!.id)!
    expect(follow.machineId).toBe(machine.id)
  })
})
