import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { getTask, listTasks, saveTask, partsForTask } from './tasks'
import { listParts } from './parts'
import type { Db } from './driver'
import type { TaskInput } from '../../shared/types'

/**
 * Spare parts on a work order.
 *
 * The rule that matters: stock is deducted exactly once, when the job is marked completed. Completing
 * the same task again — or editing it afterwards — must not take a second set off the shelf, because
 * that is how a store count quietly stops matching reality.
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

const stock = (db: Db, code: string) =>
  (db.prepare('SELECT on_hand FROM parts WHERE code = ?').get(code) as { on_hand: number }).on_hand

const base = (over: Partial<TaskInput> = {}): TaskInput => ({
  machineId: 1,
  title: 'Replace filter and test',
  plannedStart: '2026-11-01',
  plannedEnd: '2026-11-03',
  priority: 'medium',
  status: 'in_progress',
  progress: 40,
  ...over
})

describe('parts attached to a task', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('stores the parts a task expects and shows them on the row', () => {
    const filter = listParts(db).find((p) => p.code === 'FILT-100')!
    const saved = saveTask(db, base({ parts: [{ partId: filter.id, qty: 2 }] }))
    expect(saved.ok).toBe(true)

    const parts = partsForTask(db, saved.task!.id)
    expect(parts.length).toBe(1)
    expect(parts[0].code).toBe('FILT-100')
    expect(parts[0].qty).toBe(2)
    expect(parts[0].enough).toBe(true)
  })

  it('takes the parts off the shelf when the task is completed', () => {
    const filter = listParts(db).find((p) => p.code === 'FILT-100')!
    const before = stock(db, 'FILT-100')
    const saved = saveTask(db, base({ parts: [{ partId: filter.id, qty: 1 }] }))

    const completed = saveTask(
      db,
      base({
        id: saved.task!.id,
        status: 'completed',
        progress: 100,
        actualEnd: '2026-11-03',
        parts: [{ partId: filter.id, qty: 1 }]
      })
    )

    expect(completed.ok).toBe(true)
    expect(stock(db, 'FILT-100')).toBe(before - 1)

    const usage = db
      .prepare('SELECT qty, task_id FROM part_usage WHERE part_id = ? ORDER BY id DESC LIMIT 1')
      .get(filter.id) as { qty: number; task_id: number | null }
    expect(usage.qty).toBe(1)
    expect(usage.task_id).toBe(saved.task!.id)
  })

  it('does not take a second set when the same completed task is saved again', () => {
    const filter = listParts(db).find((p) => p.code === 'FILT-100')!
    const saved = saveTask(db, base({ parts: [{ partId: filter.id, qty: 1 }] }))
    const completing = base({
      id: saved.task!.id,
      status: 'completed',
      progress: 100,
      actualEnd: '2026-11-03',
      parts: [{ partId: filter.id, qty: 1 }]
    })
    saveTask(db, completing)
    const afterFirst = stock(db, 'FILT-100')

    // Edit the remarks, keep it completed: stock must not move again.
    saveTask(db, { ...completing, remarks: 'Checked, filter seated correctly' })
    expect(stock(db, 'FILT-100')).toBe(afterFirst)
  })

  it('completes the task but warns when there is not enough stock', () => {
    const bearing = listParts(db).find((p) => p.code === 'BRG-6205')!
    const saved = saveTask(db, base({ parts: [{ partId: bearing.id, qty: 1 }] }))
    const before = stock(db, 'BRG-6205')

    const completed = saveTask(
      db,
      base({
        id: saved.task!.id,
        status: 'completed',
        progress: 100,
        actualEnd: '2026-11-03',
        parts: [{ partId: bearing.id, qty: 99 }]
      })
    )

    expect(completed.ok).toBe(true)
    expect(completed.warnings?.join(' ')).toMatch(/not deducted|only/i)
    expect(stock(db, 'BRG-6205')).toBe(before)
    expect(getTask(db, saved.task!.id)?.status).toBe('completed')
  })

  it('clears the parts when they are removed from the task', () => {
    const filter = listParts(db).find((p) => p.code === 'FILT-100')!
    const saved = saveTask(db, base({ parts: [{ partId: filter.id, qty: 1 }] }))
    saveTask(db, base({ id: saved.task!.id, parts: [] }))
    expect(partsForTask(db, saved.task!.id)).toEqual([])
  })

  it('ignores zero and negative quantities instead of storing nonsense', () => {
    const filter = listParts(db).find((p) => p.code === 'FILT-100')!
    const saved = saveTask(
      db,
      base({
        parts: [
          { partId: filter.id, qty: 0 },
          { partId: filter.id, qty: -3 }
        ]
      })
    )
    expect(partsForTask(db, saved.task!.id)).toEqual([])
  })

  it('lists parts for the whole task list without a query per row', () => {
    const filter = listParts(db).find((p) => p.code === 'FILT-100')!
    saveTask(db, base({ parts: [{ partId: filter.id, qty: 1 }] }))
    const tasks = listTasks(db)
    const withParts = tasks.filter((t) => t.parts.length > 0)
    expect(withParts.length).toBe(1)
    expect(withParts[0].parts[0].code).toBe('FILT-100')
  })
})
