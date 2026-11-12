import { join } from 'node:path'
import { existsSync, rmSync } from 'node:fs'

export interface SqliteProbe {
  available: boolean
  engine?: 'node:sqlite'
  version?: string
  testTable?: string
  dbFile?: string
  error?: string
}

/**
 * Capability probe for the SQLite layer.
 *
 * Factooooo deliberately uses Node's built-in `node:sqlite` driver shipped inside
 * Electron's Node runtime: no native compilation, no MSVC build tools, no prebuilt
 * binary that can fall out of ABI sync. This probe proves it works before any
 * feature depends on it.
 */
export function probeSqlite(dataDir: string): SqliteProbe {
  const dbFile = join(dataDir, 'factooooo.db')
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite')

    if (existsSync(dbFile)) {
      // keep probe non-destructive on repeat runs
    }

    const db = new DatabaseSync(dbFile)
    db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS _probe (
        id INTEGER PRIMARY KEY,
        booted_at TEXT NOT NULL
      );
    `)
    const insert = db.prepare('INSERT INTO _probe (booted_at) VALUES (?)')
    insert.run(new Date().toISOString())
    const row = db.prepare('SELECT sqlite_version() AS v, COUNT(*) AS n FROM _probe').get() as
      | { v: string; n: number }
      | undefined
    db.exec('DELETE FROM _probe')
    db.close()

    return {
      available: true,
      engine: 'node:sqlite',
      version: row?.v ?? 'unknown',
      testTable: `write+read ok (${row?.n ?? 0} rows)`,
      dbFile
    }
  } catch (err) {
    try {
      if (existsSync(dbFile)) rmSync(dbFile, { force: true })
    } catch {
      /* non fatal */
    }
    return { available: false, error: err instanceof Error ? err.message : String(err), dbFile }
  }
}
