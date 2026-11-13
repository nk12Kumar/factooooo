import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { getSettings, setTechnician, currentTechnician, DEFAULT_TECHNICIAN } from './settings'
import type { Db } from './driver'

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

describe('technician name', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('falls back to a named placeholder rather than a blank audit field', () => {
    expect(getSettings(db).technician).toBe(DEFAULT_TECHNICIAN)
    expect(currentTechnician(db)).toBe('Operator')
  })

  it('remembers the name across reads', () => {
    setTechnician(db, 'Neeraj')
    expect(getSettings(db).technician).toBe('Neeraj')
    expect(currentTechnician(db)).toBe('Neeraj')
  })

  it('tidies whitespace and refuses to store nothing', () => {
    setTechnician(db, '   Ravi   Kumar  ')
    expect(getSettings(db).technician).toBe('Ravi Kumar')

    setTechnician(db, '     ')
    expect(getSettings(db).technician).toBe(DEFAULT_TECHNICIAN)
  })

  it('caps a name at a length the record can hold', () => {
    setTechnician(db, 'x'.repeat(200))
    expect(getSettings(db).technician.length).toBe(60)
  })
})
