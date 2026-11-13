import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { completePlan, getHistory, getSchedule } from './maintenance'
import { listParts, partsForPlan, consumeParts, stockAnswer } from './parts'
import { askDatabase } from './ask'
import type { Db } from './driver'

/**
 * Spare parts: the stock count, taking it, and answering "do we have it?".
 *
 * The number that matters is on_hand, so every test here reads it back after an action rather than
 * trusting the action's own return value.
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

function stock(db: Db, code: string): number {
  const row = db.prepare('SELECT on_hand FROM parts WHERE code = ?').get(code) as { on_hand: number }
  return row.on_hand
}

describe('parts store', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('seeds a store with parts below their reorder point', () => {
    const parts = listParts(db)
    expect(parts.length).toBeGreaterThanOrEqual(8)
    expect(parts.some((p) => p.low)).toBe(true)
    expect(parts[0]).toHaveProperty('onHand')
  })

  it('knows which parts a plan consumes, and whether there are enough', () => {
    const plan = getSchedule(db).find((p) => partsForPlan(db, p.planId).length > 0)!
    expect(plan).toBeDefined()
    const parts = partsForPlan(db, plan.planId)
    expect(parts.length).toBeGreaterThan(0)
    expect(parts[0]).toHaveProperty('enough')
  })

  it('takes stock from the shelf and records who took it', () => {
    const before = stock(db, 'FILT-100')
    const part = listParts(db).find((p) => p.code === 'FILT-100')!

    const result = consumeParts(db, 1, null, [{ partId: part.id, qty: 1 }], '2026-11-13', 'Ravi')
    expect(result.ok).toBe(true)
    expect(stock(db, 'FILT-100')).toBe(before - 1)

    const usage = db
      .prepare('SELECT qty, by_user FROM part_usage WHERE part_id = ?')
      .get(part.id) as { qty: number; by_user: string }
    expect(usage.qty).toBe(1)
    expect(usage.by_user).toBe('Ravi')
  })

  it('refuses to take more than is on the shelf rather than going negative', () => {
    const part = listParts(db).find((p) => p.code === 'FILT-100')!
    const result = consumeParts(db, 1, null, [{ partId: part.id, qty: 999 }], '2026-11-13', 'Ravi')
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/only/i)
    expect(stock(db, 'FILT-100')).toBe(part.onHand)
  })

  it('rejects a nonsense quantity', () => {
    const part = listParts(db)[0]
    expect(consumeParts(db, 1, null, [{ partId: part.id, qty: 0 }], '2026-11-13', 'x').ok).toBe(false)
    expect(consumeParts(db, 1, null, [{ partId: part.id, qty: -2 }], '2026-11-13', 'x').ok).toBe(false)
  })

  it('warns when a deduction pushes a part below its reorder point', () => {
    const part = listParts(db).find((p) => p.code === 'BRG-6205')! // 3 on hand, reorder at 4
    const result = consumeParts(db, 1, null, [{ partId: part.id, qty: 1 }], '2026-11-13', 'Ravi')
    expect(result.ok).toBe(true)
    expect(result.warnings.join(' ')).toMatch(/low/i)
  })
})

describe('completing a job with parts', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('deducts the parts and links the usage to the completion', () => {
    const plan = getSchedule(db).find((p) => partsForPlan(db, p.planId).length > 0)!
    const needed = partsForPlan(db, plan.planId)[0]
    const before = stock(db, needed.code)

    const result = completePlan(db, plan.planId, 'Ravi', {
      note: 'Replaced and tested',
      parts: [{ partId: needed.partId, qty: needed.qty }]
    })

    expect(result.ok).toBe(true)
    expect(stock(db, needed.code)).toBe(before - needed.qty)

    const history = getHistory(db, 5)
    expect(history[0].note).toBe('Replaced and tested')
    const usage = db
      .prepare('SELECT history_id FROM part_usage ORDER BY id DESC LIMIT 1')
      .get() as { history_id: number | null }
    expect(usage.history_id).toBe(history[0].id)
  })

  it('still records the completion when no parts are taken', () => {
    const plan = getSchedule(db).find((p) => p.state === 'overdue')!
    const result = completePlan(db, plan.planId, 'Ravi', { note: 'checked, no parts needed' })
    expect(result.ok).toBe(true)
    expect(getHistory(db, 5)[0].note).toBe('checked, no parts needed')
  })
})

describe('asking about spares', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('answers "do we have the filter" with stock, not with a procedure', () => {
    const answer = askDatabase(db, 'do we have the filter')
    expect(answer.kind).toBe('data')
    expect(answer.columns).toContain('On hand')
    expect(answer.rows.length).toBeGreaterThan(0)
    expect(answer.rows.some((row) => String(row[0]).startsWith('FILT'))).toBe(true)
  })

  it('finds a part by its code', () => {
    const answer = askDatabase(db, 'stock of BELT-A42')
    expect(answer.rows[0][0]).toBe('BELT-A42')
  })

  it('lists what is below the reorder point', () => {
    const answer = askDatabase(db, 'what is low stock')
    expect(answer.rows.length).toBeGreaterThan(0)
    for (const row of answer.rows) expect(row[5]).toBe('LOW')
    expect(answer.title).toMatch(/below the reorder point/i)
  })

  it('stays out of the way of a procedure question', () => {
    const answer = askDatabase(db, 'how do i replace the filter')
    expect(answer.kind).toBe('none')
  })
})

describe('filters inside list answers', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('narrows overdue work to a line', () => {
    const all = askDatabase(db, 'which jobs are overdue')
    const lineB = askDatabase(db, 'which jobs are overdue on line B')
    expect(lineB.rows.length).toBeLessThanOrEqual(all.rows.length)
    expect(lineB.filter).toContain('line B')
  })

  it('narrows to critical jobs only', () => {
    const answer = askDatabase(db, 'overdue critical jobs')
    expect(answer.filter).toContain('critical')
    for (const row of answer.rows) {
      const tag = String(row[0])
      const asset = db.prepare('SELECT criticality FROM assets WHERE tag = ?').get(tag) as { criticality: string }
      expect(asset.criticality).toBe('critical')
    }
  })

  it('applies the same filters to the due list', () => {
    const answer = askDatabase(db, 'what is due on line A in the next 14 days')
    expect(answer.filter).toContain('line A')
  })
})
