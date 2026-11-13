/**
 * Date helpers — one implementation, used by the seed, the queries and the question parser.
 *
 * Dates are handled as plain `YYYY-MM-DD` strings in **UTC**. That is deliberate: a maintenance
 * interval is a calendar day count, not an instant, and mixing local time into it produces
 * off-by-one due dates around midnight and at daylight-saving boundaries.
 */

const pad = (n: number) => String(n).padStart(2, '0')

export function isoOf(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

export function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

export function todayIso(): string {
  const now = new Date()
  // shift by the local offset so "today" matches the operators calendar, not UTC
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return isoOf(local)
}

export function addDays(iso: string, days: number): string {
  const d = parseIso(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return isoOf(d)
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((parseIso(toIso).getTime() - parseIso(fromIso).getTime()) / 86_400_000)
}

/** Monday of the week containing `date`. */
export function mondayOf(date: Date): Date {
  const copy = new Date(date.getTime())
  const day = (copy.getUTCDay() + 6) % 7
  copy.setUTCDate(copy.getUTCDate() - day)
  return copy
}

/** First and last day of a month by index (0 = January). */
export function monthBounds(year: number, monthIndex: number): { from: string; to: string } {
  const from = new Date(Date.UTC(year, monthIndex, 1))
  const to = new Date(Date.UTC(year, monthIndex + 1, 0))
  return { from: isoOf(from), to: isoOf(to) }
}

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]
