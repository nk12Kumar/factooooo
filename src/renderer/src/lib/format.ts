/** Display formatting shared by the maintenance workspace. */

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function fmtDate(iso: string | null): string {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

export function fmtShort(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}

/** Relative wording for a day offset; the sign carries the meaning. */
export function relative(days: number): string {
  if (days === 0) return 'due today'
  if (days === 1) return 'due tomorrow'
  if (days === -1) return '1 day late'
  if (days < 0) return `${Math.abs(days)} days late`
  return `in ${days} days`
}

export const fmtNum = (n: number): string => n.toLocaleString('en-GB')

export const unitLabel = (unit: string | null): string => (unit === 'cycles' ? 'cyc' : 'h')

/** Priority / criticality dot colours, in one place so the three views agree. */
export const PRIORITY_COLOR: Record<string, string> = {
  critical: 'bg-danger',
  high: 'bg-amber',
  medium: 'bg-info',
  low: 'bg-ink-mute/60'
}
