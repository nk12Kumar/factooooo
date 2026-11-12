import { join } from 'node:path'
import { openDb, type Db } from './driver'
import { migrate, isSeeded } from './schema'
import { seedDemoData } from './seed'
import { seedGuides } from './guides-seed'

let db: Db | null = null
let openPath: string | null = null

/**
 * Single long-lived connection for the application's own data.
 * Opening is idempotent: schema migration runs on every start, demo data is seeded only when
 * the database is empty, so a user's completed work orders are never reset.
 */
export function getDb(dataDir: string): Db {
  const file = join(dataDir, 'factooooo.db')
  if (db && openPath === file) return db

  db?.close()
  const next = openDb(file)
  migrate(next)
  if (!isSeeded(next)) seedDemoData(next)
  seedGuides(next)

  db = next
  openPath = file
  return db
}

export function closeDb(): void {
  db?.close()
  db = null
  openPath = null
}
