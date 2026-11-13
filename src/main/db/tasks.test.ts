import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import {
  dashboard,
  deleteTask,
  getTask,
  isOverdue,
  listCategories,
  listMachines,
  listTasks,
  listTechnicians,
  saveTask,
  statusByMachine
} from './tasks'
import { todayIso } from '../lib/dates'
import type { Db } from './driver'
import type { TaskInput } from '../../shared/types'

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

const baseInput = (over: Partial<TaskInput> = {}): TaskInput => ({
  machineId: 1,
  title: 'Test task',
  plannedStart: '2026-11-01',
  plannedEnd: '2026-11-05',
  priority: 'medium',
  status: 'not_started',
  progress: 0,
  ...over
})

describe('seed and lookups', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('seeds machines, people, categories and a month of work', () => {
    expect(listMachines(db).length).toBeGreaterThanOrEqual(6)
    expect(listTechnicians(db).filter((t) => t.role === 'technician').length).toBeGreaterThanOrEqual(3)
    expect(listTechnicians(db).filter((t) => t.role === 'supervisor').length).toBe(1)
    expect(listCategories(db).length).toBeGreaterThanOrEqual(5)
    expect(listTasks(db).length).toBe(24)
  })

  it('gives every task a machine, an owner and a category', () => {
    for (const task of listTasks(db)) {
      expect(task.machineCode).toMatch(/^MC-/)
      expect(task.technicianName).toBeTruthy()
      expect(task.categoryName).toBeTruthy()
    }
  })
})

describe('dashboard', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('counts every status and they add up to the total', () => {
    const d = dashboard(db)
    expect(d.total).toBe(24)
    expect(d.notStarted + d.inProgress + d.completed + d.delayed).toBe(d.total)
    expect(d.completionPct).toBeGreaterThan(0)
    expect(d.completionPct).toBeLessThanOrEqual(100)
  })

  it('computes the completion percentage from the rows, not a stored figure', () => {
    const d = dashboard(db)
    expect(d.completionPct).toBe(Math.round((d.completed / d.total) * 1000) / 10)
  })

  it('counts overdue work as incomplete work past its planned finish', () => {
    const d = dashboard(db)
    const fromList = listTasks(db).filter((t) => t.overdue).length
    expect(d.overdue).toBe(fromList)
  })

  it('lists recent activity newest first', () => {
    const d = dashboard(db)
    expect(d.recent.length).toBeGreaterThan(0)
    for (let i = 1; i < d.recent.length; i++) {
      expect(d.recent[i - 1].updatedAt >= d.recent[i].updatedAt).toBe(true)
    }
  })
})

describe('overdue rule', () => {
  it('never calls a completed task overdue, however late it finished', () => {
    const today = todayIso()
    expect(isOverdue({ plannedEnd: '2020-01-01', status: 'completed' }, today)).toBe(false)
    expect(isOverdue({ plannedEnd: '2020-01-01', status: 'in_progress' }, today)).toBe(true)
    expect(isOverdue({ plannedEnd: '2099-01-01', status: 'delayed' }, today)).toBe(false)
  })
})

describe('saving a task', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('rejects a task without a usable title or machine', () => {
    expect(saveTask(db, baseInput({ title: 'ab' })).ok).toBe(false)
    expect(saveTask(db, baseInput({ machineId: 0 })).ok).toBe(false)
    expect(saveTask(db, baseInput({ plannedStart: '', plannedEnd: '' })).ok).toBe(false)
  })

  it('rejects dates that run backwards', () => {
    const res = saveTask(db, baseInput({ plannedStart: '2026-11-10', plannedEnd: '2026-11-01' }))
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/before the planned start/i)
  })

  it('forces a completed task to 100 % and demands a finish date', () => {
    const refused = saveTask(db, baseInput({ status: 'completed', progress: 40 }))
    expect(refused.ok).toBe(false)
    expect(refused.error).toMatch(/actual finish/i)

    const saved = saveTask(db, baseInput({ status: 'completed', progress: 40, actualEnd: '2026-11-05' }))
    expect(saved.ok).toBe(true)
    expect(saved.task?.progress).toBe(100)
  })

  it('demands a reason for a delay, because the reason is the useful part', () => {
    const refused = saveTask(db, baseInput({ status: 'delayed' }))
    expect(refused.ok).toBe(false)
    expect(refused.error).toMatch(/why the task is delayed/i)

    const saved = saveTask(db, baseInput({ status: 'delayed', delayReason: 'Waiting for spare part' }))
    expect(saved.ok).toBe(true)
    expect(saved.task?.delayReason).toBe('Waiting for spare part')
  })

  it('rejects an actual finish before an actual start', () => {
    const res = saveTask(
      db,
      baseInput({ actualStart: '2026-11-05', actualEnd: '2026-11-01', status: 'completed' })
    )
    expect(res.ok).toBe(false)
  })

  it('creates a task that then appears in the list', () => {
    const before = listTasks(db).length
    const res = saveTask(db, baseInput({ title: 'Replace coolant pump seal', priority: 'high' }))
    expect(res.ok).toBe(true)
    expect(listTasks(db).length).toBe(before + 1)
    expect(listTasks(db).some((t) => t.title === 'Replace coolant pump seal')).toBe(true)
  })

  it('updates progress and status in place', () => {
    const created = saveTask(db, baseInput()).task!
    const updated = saveTask(
      db,
      baseInput({ id: created.id, status: 'in_progress', progress: 55, actualStart: '2026-11-02' })
    )
    expect(updated.ok).toBe(true)
    const again = getTask(db, created.id)!
    expect(again.progress).toBe(55)
    expect(again.status).toBe('in_progress')
  })

  it('clamps progress into 0–100', () => {
    const low = saveTask(db, baseInput({ progress: -20 })).task!
    expect(low.progress).toBe(0)
    const high = saveTask(db, baseInput({ progress: 500 })).task!
    expect(high.progress).toBe(100)
  })

  it('refuses to update a task that is not there', () => {
    expect(saveTask(db, baseInput({ id: 999_999 })).ok).toBe(false)
  })
})

describe('deleting and reporting', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('deletes a task and refuses an unknown one', () => {
    const task = listTasks(db)[0]
    expect(deleteTask(db, task.id).ok).toBe(true)
    expect(getTask(db, task.id)).toBeNull()
    expect(deleteTask(db, task.id).ok).toBe(false)
  })

  it('summarises status per machine with totals that match the task list', () => {
    const perMachine = statusByMachine(db)
    expect(perMachine.length).toBeGreaterThanOrEqual(6)
    const totalFromReport = perMachine.reduce((s, m) => s + m.total, 0)
    expect(totalFromReport).toBe(listTasks(db).length)
  })

  it('filters by technician and by status', () => {
    const techId = listTasks(db)[0].technicianId!
    const mine = listTasks(db, { technicianId: techId })
    expect(mine.length).toBeGreaterThan(0)
    for (const t of mine) expect(t.technicianId).toBe(techId)

    const completed = listTasks(db, { status: 'completed' })
    for (const t of completed) expect(t.status).toBe('completed')
  })
})
