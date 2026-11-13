import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { listMachines, listTasks, listTechnicians, listCategories } from './tasks'
import { deleteCategory, deleteMachine, deletePerson, saveCategory, saveMachine, savePerson } from './masterdata'
import type { Db } from './driver'

/**
 * Master data rules.
 *
 * The two that matter: codes and names stay unique, and anything still referenced by work refuses to
 * be deleted. A delete button that quietly orphans maintenance history would be a disaster disguised
 * as convenience.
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

describe('machines', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('adds a machine and normalises the code', () => {
    const res = saveMachine(db, { code: 'mc-09', name: 'Cooling tower', line: 'Utilities' })
    expect(res.ok).toBe(true)
    expect(res.value?.code).toBe('MC-09')
    expect(listMachines(db).some((m) => m.code === 'MC-09')).toBe(true)
  })

  it('refuses a duplicate code with a readable message', () => {
    const res = saveMachine(db, { code: 'MC-01', name: 'Another lathe', line: 'Line A' })
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/already exists/i)
  })

  it('refuses an incomplete machine', () => {
    expect(saveMachine(db, { code: '', name: 'x', line: 'Line A' }).ok).toBe(false)
    expect(saveMachine(db, { code: 'MC-10', name: '', line: 'Line A' }).ok).toBe(false)
    expect(saveMachine(db, { code: 'MC-10', name: 'Thing', line: '' }).ok).toBe(false)
  })

  it('updates a machine in place', () => {
    const machine = listMachines(db)[0]
    const res = saveMachine(db, {
      id: machine.id,
      code: machine.code,
      name: 'Renamed machine',
      line: machine.line,
      criticality: 'critical'
    })
    expect(res.ok).toBe(true)
    const after = listMachines(db).find((m) => m.id === machine.id)!
    expect(after.name).toBe('Renamed machine')
    expect(after.criticality).toBe('critical')
  })

  it('refuses to delete a machine that still has tasks, and says how many', () => {
    const machine = listMachines(db).find((m) => listTasks(db).some((t) => t.machineId === m.id))!
    const res = deleteMachine(db, machine.id)
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/still has \d+ task/i)
    expect(listMachines(db).some((m) => m.id === machine.id)).toBe(true)
  })

  it('deletes a machine nobody has worked on', () => {
    const created = saveMachine(db, { code: 'MC-99', name: 'Spare machine', line: 'Store' })
    const res = deleteMachine(db, created.value!.id)
    expect(res.ok).toBe(true)
    expect(listMachines(db).some((m) => m.code === 'MC-99')).toBe(false)
  })
})

describe('people', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('adds a technician and a supervisor', () => {
    expect(savePerson(db, { name: 'Deepa Rao', role: 'technician' }).ok).toBe(true)
    expect(savePerson(db, { name: 'Karan Mehta', role: 'supervisor' }).ok).toBe(true)
    const people = listTechnicians(db)
    expect(people.find((p) => p.name === 'Deepa Rao')?.role).toBe('technician')
    expect(people.find((p) => p.name === 'Karan Mehta')?.role).toBe('supervisor')
  })

  it('refuses a duplicate name', () => {
    const res = savePerson(db, { name: 'Ravi Kumar', role: 'technician' })
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/already on the list/i)
  })

  it('refuses to delete someone who still has tasks', () => {
    const busy = listTechnicians(db).find((p) => listTasks(db).some((t) => t.technicianId === p.id))!
    const res = deletePerson(db, busy.id)
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/assigned to \d+ task/i)
  })

  it('can mark someone inactive instead of deleting them', () => {
    const person = listTechnicians(db)[1]
    const res = savePerson(db, { id: person.id, name: person.name, role: person.role, active: false })
    expect(res.ok).toBe(true)
    expect(listTechnicians(db).find((p) => p.id === person.id)?.active).toBe(false)
  })
})

describe('categories', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('adds a category with a colour', () => {
    const res = saveCategory(db, { name: 'Warranty work', colour: '#123456' })
    expect(res.ok).toBe(true)
    expect(listCategories(db).some((c) => c.name === 'Warranty work' && c.colour === '#123456')).toBe(true)
  })

  it('falls back to a plain colour rather than storing nonsense', () => {
    const res = saveCategory(db, { name: 'Odd colour', colour: 'blue-ish' })
    expect(res.value?.colour).toBe('#64748b')
  })

  it('refuses a duplicate category', () => {
    expect(saveCategory(db, { name: 'Preventive' }).ok).toBe(false)
  })

  it('deletes a category that is in use, keeping the tasks', () => {
    const category = listCategories(db).find((c) => listTasks(db).some((t) => t.categoryId === c.id))!
    const before = listTasks(db).filter((t) => t.categoryId === category.id).length
    const res = deleteCategory(db, category.id)
    expect(res.ok).toBe(true)
    expect(res.error).toMatch(/kept their history/i)

    const after = listTasks(db)
    expect(after.length).toBe(24)
    expect(after.filter((t) => t.categoryId === category.id).length).toBe(0)
    expect(before).toBeGreaterThan(0)
  })
})
