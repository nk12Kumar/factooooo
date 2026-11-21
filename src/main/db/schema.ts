import type { Db } from './driver'

/**
 * Planned-maintenance schema.
 *
 * Every row carries `source`: 'sim' for seeded demonstration data, later 'csv', 'opcua',
 * 'mqtt' or 's7' for imported or machine-derived records. The UI reads this column to label
 * provenance, so simulated data can never be mistaken for real plant data.
 * Plans can be triggered two ways:
 *   calendar  -> due when today >= next_due
 *   meter     -> due when the asset's own counter passes meter_last + meter_interval
 * Assets therefore carry runtime hours and a cycle count, which meter-triggered plans measure
 * against. Both are columns on the row, so a usage-based due state is never guessed by the UI.
 */
export const SCHEMA_VERSION = 9

/**
 * Migration strategy.
 *
 * `CREATE TABLE IF NOT EXISTS` keeps the schema floor idempotent for a fresh database, and
 * `PRAGMA user_version` records how far an existing database has been brought forward, so additive
 * column work runs once rather than being inferred from the table_info of every start. A future
 * destructive change gets its own numbered step here instead of another inference.
 */
export function migrate(db: Db): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined
  const current = row?.user_version ?? 0

  db.exec(`
    CREATE TABLE IF NOT EXISTS assets (
      id            INTEGER PRIMARY KEY,
      tag           TEXT NOT NULL UNIQUE,
      name          TEXT NOT NULL,
      line          TEXT NOT NULL,
      criticality   TEXT NOT NULL CHECK (criticality IN ('critical','high','medium','low')),
      commissioned  TEXT NOT NULL,
      runtime_hours REAL NOT NULL DEFAULT 0,
      cycle_count   INTEGER NOT NULL DEFAULT 0,
      source        TEXT NOT NULL DEFAULT 'sim'
    );

    CREATE TABLE IF NOT EXISTS pm_plans (
      id            INTEGER PRIMARY KEY,
      asset_id      INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      title         TEXT NOT NULL,
      task_code     TEXT NOT NULL,
      interval_days INTEGER NOT NULL,
      trigger_type    TEXT NOT NULL DEFAULT 'calendar' CHECK (trigger_type IN ('calendar','meter')),
      meter_unit      TEXT CHECK (meter_unit IN ('hours','cycles')),
      meter_interval  REAL,
      meter_last      REAL,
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

    CREATE TABLE IF NOT EXISTS guides (
      id         INTEGER PRIMARY KEY,
      doc_ref    TEXT NOT NULL,
      title      TEXT NOT NULL,
      asset_tags TEXT NOT NULL DEFAULT '',
      source     TEXT NOT NULL DEFAULT 'sim'
    );

    CREATE TABLE IF NOT EXISTS guide_sections (
      id       INTEGER PRIMARY KEY,
      guide_id INTEGER NOT NULL REFERENCES guides(id) ON DELETE CASCADE,
      title    TEXT NOT NULL,
      tags     TEXT NOT NULL DEFAULT '',
      spec     TEXT,
      steps    TEXT NOT NULL,
      source   TEXT NOT NULL DEFAULT 'sim'
    );

    CREATE INDEX IF NOT EXISTS idx_sections_guide ON guide_sections(guide_id);

    -- Append-only trail of what happened to a plan. Completing, deferring, skipping and meter
    -- updates land here, so an auditor can see who moved a date and why, which the history table
    -- alone cannot answer because it only records completions.
    CREATE TABLE IF NOT EXISTS maintenance_events (
      id       INTEGER PRIMARY KEY,
      plan_id  INTEGER,
      asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      kind     TEXT NOT NULL CHECK (kind IN ('complete','defer','skip','meter')),
      at       TEXT NOT NULL,
      by_user  TEXT NOT NULL,
      reason   TEXT,
      detail   TEXT,
      source   TEXT NOT NULL DEFAULT 'sim'
    );

    -- Meter readings as a time series rather than a single overwritten number: a rate and a history
    -- are what a "due in about six days" estimate needs later.
    CREATE TABLE IF NOT EXISTS meter_readings (
      id          INTEGER PRIMARY KEY,
      asset_id    INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      recorded_at TEXT NOT NULL,
      hours       REAL,
      cycles      REAL,
      source      TEXT NOT NULL DEFAULT 'sim'
    );

    CREATE INDEX IF NOT EXISTS idx_events_plan  ON maintenance_events(plan_id);
    CREATE INDEX IF NOT EXISTS idx_events_at    ON maintenance_events(at);
    CREATE INDEX IF NOT EXISTS idx_meter_asset  ON meter_readings(asset_id, recorded_at);

    -- Small key/value store for the few facts that belong to the installation rather than the plant:
    -- who is using it, and anything else that must survive a restart.
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- Spare parts, and what each job consumes. The question that actually stops a job is
    -- "do we have the filter?", so stock lives where the plan is, not in a separate system.
    CREATE TABLE IF NOT EXISTS parts (
      id       INTEGER PRIMARY KEY,
      code     TEXT NOT NULL UNIQUE,
      name     TEXT NOT NULL,
      unit     TEXT NOT NULL DEFAULT 'pcs',
      on_hand  REAL NOT NULL DEFAULT 0,
      min_qty  REAL NOT NULL DEFAULT 0,
      location TEXT,
      source   TEXT NOT NULL DEFAULT 'sim'
    );

    CREATE TABLE IF NOT EXISTS plan_parts (
      id      INTEGER PRIMARY KEY,
      plan_id INTEGER NOT NULL REFERENCES pm_plans(id) ON DELETE CASCADE,
      part_id INTEGER NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
      qty     REAL NOT NULL DEFAULT 1
    );

    -- What was actually taken from the store, tied to the completion that consumed it.
    CREATE TABLE IF NOT EXISTS part_usage (
      id         INTEGER PRIMARY KEY,
      part_id    INTEGER NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
      history_id INTEGER,
      asset_id   INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      qty        REAL NOT NULL,
      at         TEXT NOT NULL,
      by_user    TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_plan_parts ON plan_parts(plan_id);
    CREATE INDEX IF NOT EXISTS idx_usage_part  ON part_usage(part_id, at);

    -- ---------------------------------------------------------------------------------------------
    -- Work-order model: a maintenance task with planned and actual dates, an owner and a progress
    -- figure. Deliberately separate from the recurring pm_plans above, because a job that can be
    -- 40 % done and delayed for a stated reason is a different thing from a due date that rolls
    -- forward. Both live here while the older workspace is retired.
    -- ---------------------------------------------------------------------------------------------
    CREATE TABLE IF NOT EXISTS machines (
      id          INTEGER PRIMARY KEY,
      code        TEXT NOT NULL UNIQUE,
      name        TEXT NOT NULL,
      line        TEXT NOT NULL,
      location    TEXT,
      criticality TEXT NOT NULL DEFAULT 'medium',
      source      TEXT NOT NULL DEFAULT 'sim'
    );

    CREATE TABLE IF NOT EXISTS technicians (
      id     INTEGER PRIMARY KEY,
      name   TEXT NOT NULL UNIQUE,
      role   TEXT NOT NULL DEFAULT 'technician' CHECK (role IN ('supervisor','technician')),
      active INTEGER NOT NULL DEFAULT 1,
      source TEXT NOT NULL DEFAULT 'sim'
    );

    CREATE TABLE IF NOT EXISTS categories (
      id     INTEGER PRIMARY KEY,
      name   TEXT NOT NULL UNIQUE,
      colour TEXT NOT NULL DEFAULT '#64748b',
      source TEXT NOT NULL DEFAULT 'sim'
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id             INTEGER PRIMARY KEY,
      machine_id     INTEGER NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
      category_id    INTEGER REFERENCES categories(id) ON DELETE SET NULL,
      technician_id  INTEGER REFERENCES technicians(id) ON DELETE SET NULL,
      title          TEXT NOT NULL,
      description    TEXT,
      planned_start  TEXT NOT NULL,
      planned_end    TEXT NOT NULL,
      actual_start   TEXT,
      actual_end     TEXT,
      priority       TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
      status         TEXT NOT NULL DEFAULT 'not_started'
                     CHECK (status IN ('not_started','in_progress','completed','delayed')),
      progress       INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
      remarks        TEXT,
      delay_reason   TEXT,
      -- A repeating job. 'none' means it happens once; anything else spawns the next occurrence when
      -- this one is completed, scheduled from the planned dates rather than from the day it was closed,
      -- so a late month does not drift the whole future of the plan.
      recurrence       TEXT NOT NULL DEFAULT 'none'
                       CHECK (recurrence IN ('none','days','weekly','monthly','quarterly','yearly')),
      recurrence_days  INTEGER,
      -- which job spawned this one, so completing a job twice cannot create twice
      recurrence_of    INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
      created_at     TEXT NOT NULL,
      updated_at     TEXT NOT NULL,
      source         TEXT NOT NULL DEFAULT 'user'
    );

    -- Parts a task is expected to consume, and the photo that proves the work was done.
    CREATE TABLE IF NOT EXISTS task_parts (
      id      INTEGER PRIMARY KEY,
      task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      part_id INTEGER NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
      qty     REAL NOT NULL DEFAULT 1,
      UNIQUE(task_id, part_id)
    );

    CREATE INDEX IF NOT EXISTS idx_task_parts ON task_parts(task_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_machine  ON tasks(machine_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_tech     ON tasks(technician_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_planned  ON tasks(planned_end);
    CREATE INDEX IF NOT EXISTS idx_tasks_status   ON tasks(status);
  `)

  // v1 → v2: usage-based triggers. Guarded by user_version so it runs once per database.
  if (current < 2) {
    ensureColumn(db, 'assets', 'runtime_hours', 'runtime_hours REAL NOT NULL DEFAULT 0')
    ensureColumn(db, 'assets', 'cycle_count', 'cycle_count INTEGER NOT NULL DEFAULT 0')
    ensureColumn(db, 'pm_plans', 'trigger_type', "trigger_type TEXT NOT NULL DEFAULT 'calendar'")
    ensureColumn(db, 'pm_plans', 'meter_unit', 'meter_unit TEXT')
    ensureColumn(db, 'pm_plans', 'meter_interval', 'meter_interval REAL')
    ensureColumn(db, 'pm_plans', 'meter_last', 'meter_last REAL')
  }

  // v5 → v6: a photo per completion, and a note in the technician's own words.
  if (current < 6) {
    ensureColumn(db, 'maintenance_history', 'photo_path', 'photo_path TEXT')
    ensureColumn(db, 'maintenance_history', 'note', 'note TEXT')
  }

  // v8 → v9: a work order can repeat.
  if (current < 9) {
    ensureColumn(db, 'tasks', 'recurrence', "recurrence TEXT NOT NULL DEFAULT 'none'")
    ensureColumn(db, 'tasks', 'recurrence_days', 'recurrence_days INTEGER')
    ensureColumn(db, 'tasks', 'recurrence_of', 'recurrence_of INTEGER')
  }

  // v7 → v8: evidence and spares belong to a work order now, not only to the old schedule.
  if (current < 8) {
    ensureColumn(db, 'tasks', 'photo_path', 'photo_path TEXT')
    // part_usage was written for the old history rows; a task id lets the same table serve both.
    ensureColumn(db, 'part_usage', 'task_id', 'task_id INTEGER')
  }

  if (current < SCHEMA_VERSION) {
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
  }
}

function ensureColumn(db: Db, table: string, column: string, definition: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`)
  }
}

export function isSeeded(db: Db): boolean {
  const row = db.prepare('SELECT COUNT(*) AS n FROM assets').get() as { n: number }
  return row.n > 0
}
