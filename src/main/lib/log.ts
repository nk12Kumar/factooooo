import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'

/**
 * Minimal structured logger.
 *
 * No dependency, one JSON object per line, written next to the database so a support conversation
 * can start with a file instead of "what does the screen say". Rotated at 2 MB, one generation kept —
 * a maintenance PC should never run out of disk because of logging.
 */

type Level = 'info' | 'warn' | 'error'

const MAX_BYTES = 2 * 1024 * 1024
let logPath: string | null = null

export function initLog(dataDir: string): string {
  const dir = join(dataDir, 'logs')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  logPath = join(dir, 'app.log')
  return logPath
}

export function logPathForDiagnostics(): string | null {
  return logPath
}

function rotateIfNeeded(): void {
  if (!logPath || !existsSync(logPath)) return
  try {
    if (statSync(logPath).size > MAX_BYTES) {
      renameSync(logPath, join(dirname(logPath), 'app.1.log'))
    }
  } catch {
    // rotation is best-effort; never fail a write because of it
  }
}

export function logEvent(level: Level, message: string, meta?: Record<string, unknown>): void {
  const line = JSON.stringify({
    at: new Date().toISOString(),
    level,
    message,
    ...(meta ?? {})
  })

  if (!logPath) {
    // before the data directory exists there is nowhere durable to write
    console.error(line)
    return
  }

  try {
    rotateIfNeeded()
    appendFileSync(logPath, `${line}\n`, 'utf8')
  } catch (err) {
    console.error(line, err)
  }

  if (level !== 'info') console.error(line)
}
