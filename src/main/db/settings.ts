import type { Db } from './driver'
import type { AppSettings, UiPrefs } from '../../shared/types'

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

export interface CurrentUser {
  id: number
  name: string
  role: 'supervisor' | 'technician'
}

/**
 * Who is using the app. No passwords, as agreed: the first version simply records the choice, which
 * is enough to decide what the sidebar offers and whose tasks are shown first. It is a convenience,
 * not a security boundary, and the app does not pretend otherwise.
 */
export function getCurrentUser(db: Db): CurrentUser | null {
  const stored = getSetting(db, 'current_user_id')
  const id = stored ? Number(stored) : NaN
  if (Number.isFinite(id)) {
    const row = db.prepare('SELECT id, name, role FROM technicians WHERE id = ? AND active = 1').get(id) as
      | { id: number; name: string; role: 'supervisor' | 'technician' }
      | undefined
    if (row) return row
  }
  // Fall back to the first supervisor, so a deleted user never leaves the app without an identity.
  const fallback = db
    .prepare("SELECT id, name, role FROM technicians WHERE active = 1 ORDER BY CASE role WHEN 'supervisor' THEN 0 ELSE 1 END, id")
    .get() as { id: number; name: string; role: 'supervisor' | 'technician' } | undefined
  return fallback ?? null
}

export function setCurrentUser(db: Db, id: number): AppSettings {
  const row = db.prepare('SELECT id, name FROM technicians WHERE id = ? AND active = 1').get(id) as
    | { id: number; name: string }
    | undefined
  if (row) {
    setSetting(db, 'current_user_id', String(row.id))
    // The signed-by name follows the person using the app; typing it twice would be silly.
    setSetting(db, 'technician', row.name)
  }
  return getSettings(db)
}

const THEMES = ['light', 'dark', 'system'] as const
const ACCENTS = ['teal', 'blue', 'violet', 'amber'] as const
const DENSITIES = ['comfortable', 'compact'] as const

/**
 * Appearance lives beside the other settings rather than in a browser store, so it travels with the
 * database: a new computer with a restored backup looks the way the old one did.
 */
export function getUiPrefs(db: Db): UiPrefs {
  const theme = getSetting(db, 'ui_theme')
  const accent = getSetting(db, 'ui_accent')
  const density = getSetting(db, 'ui_density')
  return {
    theme: THEMES.includes(theme as UiPrefs['theme']) ? (theme as UiPrefs['theme']) : 'light',
    accent: ACCENTS.includes(accent as UiPrefs['accent']) ? (accent as UiPrefs['accent']) : 'teal',
    density: DENSITIES.includes(density as UiPrefs['density']) ? (density as UiPrefs['density']) : 'comfortable'
  }
}

export function setUiPrefs(db: Db, prefs: unknown): AppSettings {
  const raw = (prefs ?? {}) as Record<string, unknown>
  const theme = String(raw.theme ?? '')
  const accent = String(raw.accent ?? '')
  const density = String(raw.density ?? '')
  if (THEMES.includes(theme as UiPrefs['theme'])) setSetting(db, 'ui_theme', theme)
  if (ACCENTS.includes(accent as UiPrefs['accent'])) setSetting(db, 'ui_accent', accent)
  if (DENSITIES.includes(density as UiPrefs['density'])) setSetting(db, 'ui_density', density)
  return getSettings(db)
}

export function getSettings(db: Db): AppSettings {
  const name = getSetting(db, 'technician')?.trim()
  return {
    technician: name && name.length > 0 ? name : DEFAULT_TECHNICIAN,
    user: getCurrentUser(db),
    ui: getUiPrefs(db)
  }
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
