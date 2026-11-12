/**
 * Minimal typed wrapper around Node's built-in SQLite driver.
 *
 * `node:sqlite` ships inside Electron's Node runtime, so there is no native module to
 * compile. The wrapper exists so the rest of the codebase never touches `require` and
 * stays type-safe.
 */

export interface Statement {
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint }
  get(...params: unknown[]): unknown
  all(...params: unknown[]): unknown[]
}

export interface Db {
  exec(sql: string): void
  prepare(sql: string): Statement
  close(): void
}

interface SqliteModule {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void
    prepare(sql: string): Statement
    close(): void
  }
}

/**
 * The main process bundle is CommonJS, so `require` exists at runtime. It is declared here
 * because this file is type-checked as an ES module, where the global `require` type is absent.
 */
declare const require: (id: string) => unknown

function loadDriver(): SqliteModule {
  return require('node:sqlite') as SqliteModule
}

export function openDb(file: string): Db {
  const { DatabaseSync } = loadDriver()
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  return {
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql),
    close: () => db.close()
  }
}
