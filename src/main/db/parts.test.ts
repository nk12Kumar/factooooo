import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { listParts, consumeParts, stockAnswer } from './parts'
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
