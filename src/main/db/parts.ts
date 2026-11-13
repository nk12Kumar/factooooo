import type { Db } from './driver'
import type { PartRow, PlanPartRow, StockAnswer } from '../../shared/types'

/**
 * Spare parts.
 *
 * Deliberately small: a code, a name, how many are on the shelf, and where. The point is not
 * warehouse management — it is answering "do we have it?" before someone drives to the machine and
 * finds out they don't, which is the most common reason planned work slips.
 */

export function listParts(db: Db): PartRow[] {
  const rows = db
    .prepare(
      `SELECT id, code, name, unit, on_hand, min_qty, location FROM parts ORDER BY code`
    )
    .all() as {
    id: number
    code: string
    name: string
    unit: string
    on_hand: number
    min_qty: number
    location: string | null
  }[]

  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    unit: r.unit,
    onHand: r.on_hand,
    minQty: r.min_qty,
    location: r.location,
    low: r.on_hand <= r.min_qty
  }))
}

/** Parts a plan is expected to consume, so the worklist can warn before the job starts. */
export function partsForPlan(db: Db, planId: number): PlanPartRow[] {
  const rows = db
    .prepare(
      `SELECT p.id AS partId, p.code, p.name, p.unit, pp.qty, p.on_hand, p.min_qty
       FROM plan_parts pp JOIN parts p ON p.id = pp.part_id
       WHERE pp.plan_id = ?
       ORDER BY p.code`
    )
    .all(planId) as {
    partId: number
    code: string
    name: string
    unit: string
    qty: number
    on_hand: number
    min_qty: number
  }[]

  return rows.map((r) => ({
    partId: r.partId,
    code: r.code,
    name: r.name,
    unit: r.unit,
    qty: r.qty,
    onHand: r.on_hand,
    enough: r.on_hand >= r.qty
  }))
}

export interface Consumption {
  partId: number
  qty: number
}

/**
 * Take stock for a completion. Refuses to go below zero rather than letting the shelf count drift
 * into fiction: a negative stock level means the store data is wrong, and saying nothing hides it.
 */
export function consumeParts(
  db: Db,
  assetId: number,
  historyId: number | null,
  uses: Consumption[],
  at: string,
  byUser: string,
  taskId: number | null = null
): { ok: boolean; error?: string; warnings: string[] } {
  const warnings: string[] = []

  for (const use of uses) {
    if (!Number.isFinite(use.qty) || use.qty <= 0) {
      return { ok: false, error: 'Quantity must be greater than zero', warnings }
    }
    const part = db.prepare('SELECT code, on_hand, name FROM parts WHERE id = ?').get(use.partId) as
      | { code: string; on_hand: number; name: string }
      | undefined
    if (!part) return { ok: false, error: `Unknown part ${use.partId}`, warnings }
    if (part.on_hand < use.qty) {
      return {
        ok: false,
        error: `Only ${part.on_hand} of ${part.code} in stock — cannot take ${use.qty}`,
        warnings
      }
    }
  }

  db.exec('BEGIN')
  try {
    for (const use of uses) {
      db.prepare('UPDATE parts SET on_hand = on_hand - ? WHERE id = ?').run(use.qty, use.partId)
      db.prepare(
        'INSERT INTO part_usage (part_id, history_id, asset_id, qty, at, by_user, task_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(use.partId, historyId, assetId, use.qty, at, byUser, taskId)

      const after = db.prepare('SELECT code, on_hand, min_qty FROM parts WHERE id = ?').get(use.partId) as {
        code: string
        on_hand: number
        min_qty: number
      }
      if (after.on_hand <= after.min_qty) {
        warnings.push(`${after.code} is now low: ${after.on_hand} left (reorder at ${after.min_qty})`)
      }
    }
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    return { ok: false, error: err instanceof Error ? err.message : String(err), warnings }
  }

  return { ok: true, warnings }
}

/** Answer "do we have the filter?" for a machine, a part code, or the whole store. */
export function stockAnswer(db: Db, query: string, assetTag?: string | null): StockAnswer {
  const q = query.toLowerCase()
  const parts = listParts(db)

  const lowOnly = /\b(low|reorder|out of stock|shortage|running out)\b/.test(q)
  const words = q.split(/\s+/).filter((w) => w.length > 3)

  const matched = parts.filter((p) => {
    if (lowOnly) return p.low
    if (p.code.toLowerCase().includes(q)) return true
    if (p.name.toLowerCase().includes(q)) return true
    return words.some((w) => p.name.toLowerCase().includes(w) || p.code.toLowerCase().includes(w))
  })

  const inScope = matched.length > 0 ? matched : lowOnly ? parts.filter((p) => p.low) : []

  // If a machine is named, note which of its plans need the matched parts.
  const neededBy: string[] = []
  if (assetTag) {
    for (const part of inScope) {
      const plan = db
        .prepare(
          `SELECT p.title FROM plan_parts pp
           JOIN parts pt ON pt.id = pp.part_id
           JOIN pm_plans p ON p.id = pp.plan_id
           JOIN assets a ON a.id = p.asset_id
           WHERE pt.id = ? AND a.tag = ?
           LIMIT 1`
        )
        .get(part.id, assetTag) as { title: string } | undefined
      if (plan) neededBy.push(`${part.code} → ${plan.title}`)
    }
  }

  return {
    parts: inScope,
    lowCount: parts.filter((p) => p.low).length,
    totalCount: parts.length,
    neededBy
  }
}
