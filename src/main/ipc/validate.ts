/**
 * IPC argument validation.
 *
 * The main process must never trust the renderer: a compromised or simply buggy renderer could send
 * NaN, a huge string or an object where a number was expected, and SQLite would happily accept some
 * of it. Every handler validates at the boundary and fails fast with a clear message.
 */

export class IpcInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'IpcInputError'
  }
}

export function intArg(value: unknown, name: string, opts: { min?: number; max?: number } = {}): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(n)) throw new IpcInputError(`${name} must be an integer`)
  if (opts.min !== undefined && n < opts.min) throw new IpcInputError(`${name} must be >= ${opts.min}`)
  if (opts.max !== undefined && n > opts.max) throw new IpcInputError(`${name} must be <= ${opts.max}`)
  return n
}

export function stringArg(value: unknown, name: string, maxLength: number): string {
  if (typeof value !== 'string') throw new IpcInputError(`${name} must be a string`)
  if (value.length > maxLength) throw new IpcInputError(`${name} is longer than ${maxLength} characters`)
  return value
}

/** Optional string: undefined and '' both mean "not supplied". */
export function optionalStringArg(value: unknown, name: string, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  return stringArg(value, name, maxLength)
}

/** Free-text question: trimmed, length-bounded, and never used as SQL (it is only tokenised). */
export function queryArg(value: unknown): string {
  const text = stringArg(value ?? '', 'query', 400).trim()
  return text
}

/** A reason is required when a job is deferred or skipped: an unexplained date change is useless. */
export function reasonArg(value: unknown): string {
  const text = stringArg(value ?? '', 'reason', 200).trim()
  if (text.length === 0) throw new IpcInputError('A reason is required')
  return text
}

/** Optional non-negative number: null and undefined both mean "not supplied". */
export function optionalNumberArg(value: unknown, name: string, max: number): number | null {
  if (value === undefined || value === null || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) throw new IpcInputError(`${name} must be a number`)
  if (n < 0) throw new IpcInputError(`${name} must not be negative`)
  if (n > max) throw new IpcInputError(`${name} is implausibly large`)
  return n
}
