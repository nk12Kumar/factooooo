import type { Db } from './driver'
import type { AppSettings } from '../../shared/types'

/**
 * Installation-level settings.
 *
 * Kept in the same database as the plant, so a backup is genuinely everything the app knows, and so
 * the technician's name travels with the records it signed.
 */

const DEFAULT_TECHNICIAN = 'Operator'
const MAX_NAME = 60

export function getSetting(db: Db, key: string): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined
  return row?.value ?? null
}

export function setSetting(db: Db, key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value
  )
}

export function getSettings(db: Db): AppSettings {
  const name = getSetting(db, 'technician')?.trim()
  return { technician: name && name.length > 0 ? name : DEFAULT_TECHNICIAN }
}

/**
 * The name that signs every completion, deferral, skip and reading.
 *
 * Defaults to "Operator" rather than an empty string: a record that says nobody did it is worse than
 * one that says an unnamed operator did, and this app should never write a blank audit field.
 */
export function setTechnician(db: Db, rawName: string): AppSettings {
  const name = rawName.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
  setSetting(db, 'technician', name.length > 0 ? name : DEFAULT_TECHNICIAN)
  return getSettings(db)
}

export function currentTechnician(db: Db): string {
  return getSettings(db).technician
}

export { DEFAULT_TECHNICIAN }
