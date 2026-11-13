import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'

/**
 * Backup and restore.
 *
 * The whole application state is one SQLite file, so the honest backup is a consistent copy of that
 * file and nothing else. The details that make this safe rather than hopeful:
 *
 *  - the write-ahead log is checkpointed first, or the copy is missing the most recent commits;
 *  - a restore keeps a dated copy of what it replaces, so a wrong choice is recoverable;
 *  - the file being restored is opened and checked before it is allowed anywhere near the real one.
 *
 * Dialogs live in the caller; this module takes paths, so the rules can be tested.
 */

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void
    prepare(sql: string): { get(...p: unknown[]): unknown }
    close(): void
  }
}

export const DB_FILENAME = 'factooooo.db'

export function dbFile(dataDir: string): string {
  return join(dataDir, DB_FILENAME)
}

export interface BackupResult {
  ok: boolean
  path?: string
  bytes?: number
  error?: string
}

/**
 * Copy the live database to `target`. `checkpoint` is injected so a test can prove the WAL handling
 * without a real Electron main process.
 */
export function saveBackup(
  dataDir: string,
  target: string,
  checkpoint: () => void = () => undefined
): BackupResult {
  const source = dbFile(dataDir)
  if (!existsSync(source)) return { ok: false, error: 'There is no database to back up yet.' }

  try {
    // Without this the copy can miss everything still in the write-ahead log.
    checkpoint()
    mkdirSync(dirname(target), { recursive: true })
    copyFileSync(source, target)
    const bytes = statSync(target).size
    if (bytes === 0) return { ok: false, error: 'The backup came out empty — nothing was written.' }
    return { ok: true, path: target, bytes }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

/** True when the file is a database this app can use, judged by the tables it must contain. */
export function looksLikeOurDatabase(file: string): boolean {
  if (!existsSync(file)) return false
  let probe: InstanceType<typeof DatabaseSync> | null = null
  try {
    probe = new DatabaseSync(file)
    const find = probe.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
    return ['assets', 'pm_plans', 'maintenance_history'].every((table) => Boolean(find.get(table)))
  } catch {
    return false
  } finally {
    try {
      probe?.close()
    } catch {
      /* already closed */
    }
  }
}

export interface RestoreResult {
  ok: boolean
  /** where the previous database was kept, so the user can go back */
  previousCopy?: string
  error?: string
}

/**
 * Replace the live database with `source`, keeping the file it replaces.
 *
 * The caller must close its open connection first: SQLite on Windows keeps the file locked, and
 * copying over a locked file is exactly how a restore corrupts the thing it was meant to rescue.
 */
export function restoreBackup(dataDir: string, source: string, stamp = new Date().toISOString().replace(/[:.]/g, '-')): RestoreResult {
  if (!looksLikeOurDatabase(source)) {
    return { ok: false, error: 'That file is not a Factooooo backup.' }
  }

  const live = dbFile(dataDir)
  const previousCopy = live.replace(/\.db$/, `.before-restore-${stamp}.db`)

  try {
    if (existsSync(live)) copyFileSync(live, previousCopy)
    // The WAL and shared-memory files belong to the old database; leaving them would mix two states.
    for (const suffix of ['-wal', '-shm']) {
      const sidecar = `${live}${suffix}`
      if (existsSync(sidecar)) rmSync(sidecar, { force: true })
    }
    copyFileSync(source, live)
    return { ok: true, previousCopy }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

/** Default filename offered in the save dialog: dated, so several backups can coexist. */
export function suggestedBackupName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `factooooo-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.db`
}
