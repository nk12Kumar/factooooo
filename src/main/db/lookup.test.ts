import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { lookupEntities } from './ask'
import type { Db } from './driver'

/**
 * Palette navigation. Typing a tag should take you to that machine, in any of the ways a person might
 * write it — this is the difference between a search box people use and one they stop using.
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

describe('palette lookup', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('ranks an exact tag first', () => {
    const hits = lookupEntities(db, 'CNC-02')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0].kind).toBe('asset')
    expect(hits[0].label.startsWith('CNC-02')).toBe(true)
  })

  it('finds the same machine however it is typed', () => {
    for (const q of ['cnc-02', 'CNC 02', 'cnc02', 'Cnc-02']) {
      const hit = lookupEntities(db, q)[0]
      expect(hit?.assetTag, `query "${q}"`).toBe('CNC-02')
    }
  })

  it('finds a machine by a word from its name', () => {
    const hits = lookupEntities(db, 'hydraulic')
    expect(hits.some((h) => h.kind === 'asset')).toBe(true)
  })

  it('finds plans by task text and labels them as plans', () => {
    const hits = lookupEntities(db, 'filter')
    expect(hits.some((h) => h.kind === 'plan')).toBe(true)
  })

  it('needs two characters before suggesting anything', () => {
    expect(lookupEntities(db, 'c')).toEqual([])
    expect(lookupEntities(db, '   ')).toEqual([])
  })

  it('caps the list so the palette stays a list, not a report', () => {
    expect(lookupEntities(db, 'a', 3).length).toBeLessThanOrEqual(3)
  })

  it('includes the asset tag on every hit, so a plan can be found by its machine', () => {
    const hits = lookupEntities(db, 'CNC-01')
    for (const h of hits) expect(h.assetTag).toBe('CNC-01')
  })
})
