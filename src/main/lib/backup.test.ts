import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/driver'
import { migrate } from '../db/schema'
import { seedDemoData } from '../db/seed'
import { completePlan, getHistory, getSchedule } from '../db/maintenance'
import { dbFile, looksLikeOurDatabase, restoreBackup, saveBackup, suggestedBackupName } from './backup'

/**
 * Backup and restore, against real files on disk.
 *
 * A backup that cannot be restored is not a backup, so each test here restores what it saved and then
 * reads the data back through the same query the UI uses.
 */

let dir = ''
let backupDir = ''

function makeDb(): Db {
  const db = openDb(dbFile(dir))
  migrate(db)
  seedDemoData(db)
  return db
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'factooooo-data-'))
  backupDir = mkdtempSync(join(tmpdir(), 'factooooo-backups-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
  rmSync(backupDir, { recursive: true, force: true })
})

describe('backup', () => {
  it('writes a copy that can be read back', () => {
    const db = makeDb()
    // WAL mode: without a checkpoint the copy can miss the most recent commits.
    const checkpoint = () => db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    const target = join(backupDir, suggestedBackupName())

    const result = saveBackup(dir, target, checkpoint)
    expect(result.ok).toBe(true)
    expect(result.bytes).toBeGreaterThan(0)
    expect(readFileSync(target).length).toBe(result.bytes!)
    expect(looksLikeOurDatabase(target)).toBe(true)
    db.close()
  })

  it('says so when there is nothing to back up', () => {
    const result = saveBackup(join(dir, 'missing'), join(backupDir, 'x.db'))
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/no database/i)
  })

  it('names backups by date, so several can sit in one folder', () => {
    expect(suggestedBackupName(new Date(2026, 10, 13))).toBe('factooooo-backup-2026-11-13.db')
  })
})

describe('restore', () => {
  it('brings data back exactly as it was saved', () => {
    let db = makeDb()
    const before = getHistory(db, 500).length
    const target = join(backupDir, 'snapshot.db')
    expect(saveBackup(dir, target, () => db.exec('PRAGMA wal_checkpoint(TRUNCATE)')).ok).toBe(true)

    // Diverge from the backup: complete a job, which adds history and moves the schedule.
    const plan = getSchedule(db).find((p) => p.state === 'overdue')!
    completePlan(db, plan.planId, 'Neeraj')
    expect(getHistory(db, 500).length).toBe(before + 1)
    db.close()

    const result = restoreBackup(dir, target, 'test-stamp')
    expect(result.ok).toBe(true)
    expect(result.previousCopy).toBeTruthy()

    db = openDb(dbFile(dir))
    migrate(db)
    expect(getHistory(db, 500).length).toBe(before)
    db.close()

    // The replaced database is kept, not thrown away: a wrong restore is recoverable.
    expect(looksLikeOurDatabase(result.previousCopy!)).toBe(true)
  })

  it('refuses a file that is not one of ours, and leaves the live data alone', () => {
    const db = makeDb()
    const before = getHistory(db, 500).length
    const junk = join(backupDir, 'notes.db')
    writeFileSync(junk, 'this is not a database')
    db.close()

    const result = restoreBackup(dir, junk, 'test-stamp')
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/not a Factooooo backup/i)

    const again = openDb(dbFile(dir))
    migrate(again)
    expect(getHistory(again, 500).length).toBe(before)
    again.close()
  })
})
