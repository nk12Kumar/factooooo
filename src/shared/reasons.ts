/**
 * Reason vocabularies shared by the worklist and the demonstration data.
 *
 * Deferral and skip reasons are asked for rather than free-typed, because a log full of "n/a" answers
 * nothing six months later — and the assistant answers "why was this deferred?" by grouping these.
 */

export const DEFER_REASONS = [
  'Waiting for spare part',
  'Machine needed in production',
  'Needs two people',
  'Access blocked by other work',
  'Other'
] as const

export const SKIP_REASONS = [
  'Machine not running',
  'Outside our scope',
  'Duplicate of another job',
  'Other'
] as const
