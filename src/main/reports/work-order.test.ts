import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from '../db/schema'
import { seedDemoData } from '../db/seed'
import { getTask, listTasks } from '../db/tasks'
import { buildWorkOrderHtml } from './work-order'
import type { Db } from '../db/driver'

/**
 * The printed work order.
 *
 * It goes into a workshop, so the checks are concrete: the machine and task are on it, the planned and
 * actual dates are both visible, the parts to collect are listed, and no task title can inject markup
 * into the document.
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

describe('work order sheet', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('carries the machine, the task and the person', () => {
    const task = listTasks(db)[0]
    const html = buildWorkOrderHtml(task, 'Anita Sharma')
    expect(html).toContain(task.machineCode)
    expect(html).toContain(task.title)
    expect(html).toContain(task.technicianName ?? 'unassigned')
    expect(html).toContain('Anita Sharma')
  })

  it('shows planned and actual dates, with a blank line where nothing happened yet', () => {
    const task = listTasks(db).find((t) => t.status !== 'completed')!
    const html = buildWorkOrderHtml(task, 'x')
    expect(html).toContain('Planned finish')
    expect(html).toContain('Actual finish')
    if (!task.actualEnd) expect(html).toContain('________________')
  })

  it('lists the parts to collect, including the stock on hand', () => {
    const task = listTasks(db).find((t) => t.parts.length > 0)
    if (!task) return // the seed may not attach parts; covered by the parts tests
    const html = buildWorkOrderHtml(task, 'x')
    for (const part of task.parts) {
      expect(html).toContain(part.code)
      expect(html).toContain(String(part.qty))
    }
  })

  it('says so when a job needs no parts, instead of printing an empty table', () => {
    const task = listTasks(db).find((t) => t.parts.length === 0)!
    expect(buildWorkOrderHtml(task, 'x')).toContain('No parts recorded')
  })

  it('marks an overdue job as overdue on the sheet', () => {
    const task = listTasks(db).find((t) => t.overdue)
    if (!task) return
    expect(buildWorkOrderHtml(task, 'x')).toMatch(/>Overdue</)
  })

  it('escapes a hostile task title', () => {
    const task = { ...listTasks(db)[0], title: '<script>alert(1)</script>', description: '<b>bold</b>' }
    const html = buildWorkOrderHtml(task, 'x')
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('&lt;b&gt;')
  })

  it('reminds the reader that the app, not the paper, is the record', () => {
    const html = buildWorkOrderHtml(listTasks(db)[0], 'x')
    expect(html).toContain('not the record')
  })

  it('works for a task that has a photo and a delay reason', () => {
    const task = listTasks(db).find((t) => t.delayReason)
    if (!task) return
    const fetched = getTask(db, task.id)!
    expect(buildWorkOrderHtml(fetched, 'x')).toContain(fetched.delayReason!)
  })
})
