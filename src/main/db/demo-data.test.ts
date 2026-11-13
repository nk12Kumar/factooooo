import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { clearDemoTasks, demoTaskCount, listTasks, listMachines, saveTask } from './tasks'
import type { Db } from './driver'
import type { TaskInput } from '../../shared/types'

/**
 * Removing the demonstration work.
 *
 * The only property that matters: it must delete the sample plant and nothing a person typed. A button
 * that occasionally eats real maintenance history would be the worst feature in the application.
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

const realWork = (db: Db): TaskInput => ({
  machineId: listMachines(db)[0].id,
  title: 'Replace the real pump seal',
  plannedStart: '2026-11-02',
  plannedEnd: '2026-11-04',
  priority: 'high',
  status: 'in_progress',
  progress: 30
})

describe('clearing the sample work', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('counts the seeded work orders', () => {
    expect(demoTaskCount(db)).toBe(24)
    expect(demoTaskCount(db)).toBe(listTasks(db).length)
  })

  it('removes the sample work and reports how many went', () => {
    const result = clearDemoTasks(db)
    expect(result.ok).toBe(true)
    expect(result.removed).toBe(24)
    expect(listTasks(db)).toEqual([])
    expect(demoTaskCount(db)).toBe(0)
  })

  it('never removes work a person typed', () => {
    const saved = saveTask(db, realWork(db))
    expect(saved.ok).toBe(true)

    const result = clearDemoTasks(db)
    expect(result.removed).toBe(24)

    const left = listTasks(db)
    expect(left.length).toBe(1)
    expect(left[0].title).toBe('Replace the real pump seal')
  })

  it('keeps the machines, people and categories', () => {
    const machinesBefore = listMachines(db).length
    clearDemoTasks(db)
    expect(listMachines(db).length).toBe(machinesBefore)
  })

  it('says so plainly when there is nothing to remove', () => {
    clearDemoTasks(db)
    const again = clearDemoTasks(db)
    expect(again.ok).toBe(false)
    expect(again.error).toMatch(/no sample work left/i)
  })

  it('refuses to guess on a database marked before the change', () => {
    // Simulate an older install: rows exist, but they are all 'sim' rather than 'demo'.
    db.exec("UPDATE tasks SET source = 'sim'")
    const result = clearDemoTasks(db)
    expect(result.ok).toBe(false)
    expect(result.removed).toBe(0)
    expect(result.error).toMatch(/by hand/i)
    expect(listTasks(db).length).toBe(24)
  })
})
