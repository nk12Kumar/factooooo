import type { Db } from './driver'

/**
 * Planned-maintenance schema.
 *
 * Every row carries `source`: 'sim' for seeded demonstration data, later 'csv', 'opcua',
 * 'mqtt' or 's7' for imported or machine-derived records. The UI reads this column to label
 * provenance, so simulated data can never be mistaken for real plant data.
 */
export const SCHEMA_VERSION = 1

export function migrate(db: Db): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS assets (
      id            INTEGER PRIMARY KEY,
      tag           TEXT NOT NULL UNIQUE,
      name          TEXT NOT NULL,
      line          TEXT NOT NULL,
      criticality   TEXT NOT NULL CHECK (criticality IN ('critical','high','medium','low')),
      commissioned  TEXT NOT NULL,
      source        TEXT NOT NULL DEFAULT 'sim'
    );

    CREATE TABLE IF NOT EXISTS pm_plans (
      id            INTEGER PRIMARY KEY,
      asset_id      INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      title         TEXT NOT NULL,
      task_code     TEXT NOT NULL,
      interval_days INTEGER NOT NULL,
      est_hours     REAL NOT NULL,
      assigned_to   TEXT NOT NULL,
      priority      TEXT NOT NULL CHECK (priority IN ('critical','high','medium','low')),
      last_done     TEXT NOT NULL,
      next_due      TEXT NOT NULL,
      notes         TEXT,
      source        TEXT NOT NULL DEFAULT 'sim'
    );

    CREATE TABLE IF NOT EXISTS maintenance_history (
      id           INTEGER PRIMARY KEY,
      plan_id      INTEGER NOT NULL REFERENCES pm_plans(id) ON DELETE CASCADE,
      asset_id     INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      completed_at TEXT NOT NULL,
      due_at       TEXT NOT NULL,
      completed_by TEXT NOT NULL,
      hours        REAL NOT NULL,
      on_time      INTEGER NOT NULL CHECK (on_time IN (0,1)),
      notes        TEXT,
      source       TEXT NOT NULL DEFAULT 'sim'
    );

    CREATE INDEX IF NOT EXISTS idx_plans_due      ON pm_plans(next_due);
    CREATE INDEX IF NOT EXISTS idx_plans_asset    ON pm_plans(asset_id);
    CREATE INDEX IF NOT EXISTS idx_history_asset  ON maintenance_history(asset_id);
    CREATE INDEX IF NOT EXISTS idx_history_done   ON maintenance_history(completed_at);
  `)
}

export function isSeeded(db: Db): boolean {
  const row = db.prepare('SELECT COUNT(*) AS n FROM assets').get() as { n: number }
  return row.n > 0
}
