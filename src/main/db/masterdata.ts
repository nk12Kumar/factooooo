import type { Db } from './driver'
import type { Category, Machine, Technician } from '../../shared/types'

/**
 * Master data: machines, people, categories.
 *
 * These are the lists every other screen depends on, so the rules are strict where it matters:
 * codes and names must be unique, and something that is still referenced by work cannot be deleted.
 * Deleting a machine with history would either orphan the record or silently destroy it — both are
 * worse than refusing and saying why.
 */

export interface SaveResult<T> {
  ok: boolean
  value?: T
  error?: string
}

export interface RemoveResult {
  ok: boolean
  error?: string
}

const clean = (s: unknown): string => (typeof s === 'string' ? s.trim() : '')

const isUniqueViolation = (err: unknown): boolean =>
  err instanceof Error && /UNIQUE constraint failed/i.test(err.message)

/* ------------------------------------------------------------------ machines */

export function saveMachine(
  db: Db,
  input: { id?: number; code: string; name: string; line: string; location?: string | null; criticality?: string }
): SaveResult<Machine> {
  const code = clean(input.code).toUpperCase()
  const name = clean(input.name)
  const line = clean(input.line)

  if (code.length < 2) return { ok: false, error: 'A machine needs a code of at least 2 characters.' }
  if (name.length < 2) return { ok: false, error: 'A machine needs a name.' }
  if (line.length < 2) return { ok: false, error: 'Say which line or area this machine belongs to.' }

  const criticality = ['low', 'medium', 'high', 'critical'].includes(input.criticality ?? '') ? input.criticality! : 'medium'

  try {
    if (input.id) {
      db.prepare('UPDATE machines SET code = ?, name = ?, line = ?, location = ?, criticality = ? WHERE id = ?').run(
        code,
        name,
        line,
        clean(input.location) || null,
        criticality,
        input.id
      )
      return { ok: true, value: machineById(db, input.id) ?? undefined }
    }
    const res = db
      .prepare('INSERT INTO machines (code, name, line, location, criticality, source) VALUES (?, ?, ?, ?, ?, ?)')
      .run(code, name, line, clean(input.location) || null, criticality, 'user')
    return { ok: true, value: machineById(db, Number(res.lastInsertRowid)) ?? undefined }
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, error: `A machine with the code ${code} already exists.` }
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

function machineById(db: Db, id: number): Machine | null {
  const row = db.prepare('SELECT id, code, name, line, location, criticality FROM machines WHERE id = ?').get(id) as
    | { id: number; code: string; name: string; line: string; location: string | null; criticality: string }
    | undefined
  return row ?? null
}

export function deleteMachine(db: Db, id: number): RemoveResult {
  const used = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE machine_id = ?').get(id) as { n: number }
  if (used.n > 0) {
    return {
      ok: false,
      error: `This machine still has ${used.n} task${used.n === 1 ? '' : 's'}. Delete or reassign those first.`
    }
  }
  const res = db.prepare('DELETE FROM machines WHERE id = ?').run(id)
  return Number(res.changes) > 0 ? { ok: true } : { ok: false, error: 'That machine no longer exists.' }
}

/* ------------------------------------------------------------------ people */

export function savePerson(
  db: Db,
  input: { id?: number; name: string; role?: string; active?: boolean }
): SaveResult<Technician> {
  const name = clean(input.name)
  if (name.length < 2) return { ok: false, error: 'A person needs a name.' }
  const role = input.role === 'supervisor' ? 'supervisor' : 'technician'
  const active = input.active === false ? 0 : 1

  try {
    if (input.id) {
      db.prepare('UPDATE technicians SET name = ?, role = ?, active = ? WHERE id = ?').run(name, role, active, input.id)
      return { ok: true, value: personById(db, input.id) ?? undefined }
    }
    const res = db
      .prepare('INSERT INTO technicians (name, role, active, source) VALUES (?, ?, ?, ?)')
      .run(name, role, active, 'user')
    return { ok: true, value: personById(db, Number(res.lastInsertRowid)) ?? undefined }
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, error: `${name} is already on the list.` }
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

function personById(db: Db, id: number): Technician | null {
  const row = db.prepare('SELECT id, name, role, active FROM technicians WHERE id = ?').get(id) as
    | { id: number; name: string; role: 'supervisor' | 'technician'; active: number }
    | undefined
  return row ? { id: row.id, name: row.name, role: row.role, active: row.active === 1 } : null
}

export function deletePerson(db: Db, id: number): RemoveResult {
  const used = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE technician_id = ?').get(id) as { n: number }
  if (used.n > 0) {
    return {
      ok: false,
      error: `This person is assigned to ${used.n} task${used.n === 1 ? '' : 's'}. Reassign those first, or mark them inactive instead.`
    }
  }
  const res = db.prepare('DELETE FROM technicians WHERE id = ?').run(id)
  return Number(res.changes) > 0 ? { ok: true } : { ok: false, error: 'That person is no longer on the list.' }
}

/* ------------------------------------------------------------------ categories */

export function saveCategory(
  db: Db,
  input: { id?: number; name: string; colour?: string }
): SaveResult<Category> {
  const name = clean(input.name)
  if (name.length < 2) return { ok: false, error: 'A category needs a name.' }
  const colour = /^#[0-9a-fA-F]{6}$/.test(clean(input.colour)) ? clean(input.colour) : '#64748b'

  try {
    if (input.id) {
      db.prepare('UPDATE categories SET name = ?, colour = ? WHERE id = ?').run(name, colour, input.id)
      const row = db.prepare('SELECT id, name, colour FROM categories WHERE id = ?').get(input.id) as Category
      return { ok: true, value: row }
    }
    const res = db.prepare('INSERT INTO categories (name, colour, source) VALUES (?, ?, ?)').run(name, colour, 'user')
    const row = db.prepare('SELECT id, name, colour FROM categories WHERE id = ?').get(Number(res.lastInsertRowid)) as Category
    return { ok: true, value: row }
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, error: `The category ${name} already exists.` }
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

/**
 * Deleting a category is allowed even when tasks use it: the tasks keep their history and simply lose
 * the label (the foreign key is ON DELETE SET NULL). Refusing here would trap the user with a
 * category they can never remove.
 */
export function deleteCategory(db: Db, id: number): RemoveResult {
  const used = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE category_id = ?').get(id) as { n: number }
  const res = db.prepare('DELETE FROM categories WHERE id = ?').run(id)
  if (Number(res.changes) === 0) return { ok: false, error: 'That category no longer exists.' }
  return {
    ok: true,
    error: used.n > 0 ? `Removed. ${used.n} task${used.n === 1 ? '' : 's'} kept their history and lost the label.` : undefined
  }
}
