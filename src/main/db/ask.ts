import type { Db } from './driver'
import type { AskAnswer } from '../../shared/types'
import { getAssets, getSchedule } from './maintenance'
import { addDays, todayIso } from './seed'

/**
 * "Ask the database" — natural-language questions answered from real rows.
 *
 * Deliberately not a language model: the question is parsed into an intent, a machine scope and a
 * time window, then a parameterised query runs. The answer carries the filter description and the
 * SQL, so every number can be reproduced by hand. Numbers come from the same query functions the
 * UI uses, which is what stops the assistant disagreeing with the screen.
 */

type Intent = 'overdue' | 'due' | 'history' | 'compliance' | 'asset'

interface Window {
  from: string
  to: string
  label: string
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function iso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`
}

function mondayOf(d: Date): Date {
  const copy = new Date(d.getTime())
  const day = (copy.getUTCDay() + 6) % 7 // Monday = 0
  copy.setUTCDate(copy.getUTCDate() - day)
  return copy
}

function resolveWindow(q: string, fallbackDays: number): Window {
  const today = new Date(`${todayIso()}T00:00:00Z`)

  if (/\blast week\b/.test(q)) {
    const monday = mondayOf(today)
    const from = new Date(monday.getTime())
    from.setUTCDate(from.getUTCDate() - 7)
    const to = new Date(monday.getTime())
    to.setUTCDate(to.getUTCDate() - 1)
    return { from: iso(from), to: iso(to), label: 'last week' }
  }
  if (/\bthis week\b/.test(q)) {
    return { from: iso(mondayOf(today)), to: iso(today), label: 'this week' }
  }
  if (/\blast month\b/.test(q)) {
    const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1))
    const to = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0))
    return { from: iso(from), to: iso(to), label: 'last month' }
  }
  if (/\bthis month\b/.test(q)) {
    const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
    return { from: iso(from), to: iso(today), label: 'this month' }
  }
  if (/\bthis year\b/.test(q)) {
    const from = new Date(Date.UTC(today.getUTCFullYear(), 0, 1))
    return { from: iso(from), to: iso(today), label: 'this year' }
  }
  const nDays = q.match(/\b(?:last|past|previous)\s+(\d{1,3})\s+days?\b/)
  if (nDays) {
    const n = Math.min(Number(nDays[1]), 365)
    return { from: addDays(todayIso(), -n), to: todayIso(), label: `the last ${n} days` }
  }
  if (/\btoday\b/.test(q)) return { from: todayIso(), to: todayIso(), label: 'today' }

  return { from: addDays(todayIso(), -fallbackDays), to: todayIso(), label: `the last ${fallbackDays} days` }
}

/** Resolve a machine from the question: exact tag, or the one asset whose name matches a word. */
function resolveAsset(db: Db, q: string, scope?: string): { tag: string | null; name?: string } {
  const assets = getAssets(db)
  if (scope) {
    const hit = assets.find((a) => a.tag.toLowerCase() === scope.toLowerCase())
    if (hit) return { tag: hit.tag, name: hit.name }
  }
  // tags written with or without the dash: cnc-01, cnc 01
  const tagPattern = /([a-z]{2,4})[- ]?(\d{1,2})\b/g
  const candidate = [...q.matchAll(tagPattern)].map((m) => `${m[1]}-${m[2].padStart(2, '0')}`)
  for (const c of candidate) {
    const hit = assets.find((a) => a.tag.toLowerCase() === c.toLowerCase())
    if (hit) return { tag: hit.tag, name: hit.name }
  }
  // name words: "compressor" -> CMP-01, "press 400" -> PRS-01
  const words = q.split(/\s+/).filter((w) => w.length > 3)
  const matches = assets.filter((a) =>
    words.some((w) => a.name.toLowerCase().includes(w) || a.line.toLowerCase().includes(w))
  )
  if (matches.length === 1) return { tag: matches[0].tag, name: matches[0].name }
  return { tag: null }
}

function detectIntent(q: string): Intent | null {
  if (/\b(compliance|on[-\s]?time|performance|rate|kpi)\b/.test(q)) return 'compliance'
  if (/\b(history|completed|complete[d]?|done|serviced|serviced last|when was|last service|log)\b/.test(q)) return 'history'
  if (/\b(overdue|late|missed|past due|behind|outstanding)\b/.test(q)) return 'overdue'
  if (/\b(due|upcoming|next|schedule[d]?|coming up)\b/.test(q)) return 'due'
  if (/\b(status|meters?|hours|cycles|info|about|tell me)\b/.test(q)) return 'asset'
  return null
}

export function askDatabase(db: Db, query: string, scope?: string): AskAnswer {
  const q = query.toLowerCase().trim()
  if (q.length < 3) {
    return { kind: 'none', title: '', summary: '', filter: '', sql: '', columns: [], rows: [] }
  }

  const intent = detectIntent(q)
  const asset = resolveAsset(db, q, scope)
  const wantsCount = /\b(how many|count|number of)\b/.test(q)
  const today = todayIso()

  const scopeLabel = asset.tag ? `${asset.tag}${asset.name ? ` (${asset.name})` : ''}` : 'all assets'

  /* ------------------------------------------------------------------ overdue */
  if (intent === 'overdue') {
    const rows = getSchedule(db).filter(
      (r) => r.state === 'overdue' && (!asset.tag || r.assetTag === asset.tag)
    )
    const hours = Math.round(rows.reduce((s, r) => s + r.estHours, 0) * 10) / 10
    return {
      kind: 'data',
      title: rows.length === 0 ? `Nothing overdue for ${scopeLabel}` : `${rows.length} job${rows.length === 1 ? '' : 's'} overdue — ${hours} h of work`,
      summary:
        rows.length === 0
          ? `No plan is past its due point as of ${today}.`
          : `Measured against today (${today}). Usage-triggered plans count as overdue only when the machine counter has passed the threshold.`,
      filter: `state = overdue · scope: ${scopeLabel} · as of ${today}`,
      sql: `schedule() WHERE state='overdue'${asset.tag ? ` AND asset_tag='${asset.tag}'` : ''}`,
      columns: wantsCount ? ['Overdue'] : ['Asset', 'Task', 'Due point', 'Late by'],
      rows: wantsCount
        ? [[rows.length]]
        : rows.map((r) => [
            r.assetTag,
            r.title,
            r.trigger === 'meter'
              ? `${Math.round(r.meterRemaining ?? 0)} ${r.meterUnit ?? 'units'} over`
              : r.nextDue,
            r.trigger === 'meter' ? 'meter' : `${Math.abs(r.daysUntil)} d`
          ])
    }
  }

  /* ------------------------------------------------------------------ due soon */
  if (intent === 'due') {
    const horizon = /\b(30|thirty)\b/.test(q) ? 30 : /(7|seven)\b/.test(q) ? 7 : 7
    const rows = getSchedule(db).filter(
      (r) =>
        !r.state.includes('over') &&
        r.state !== 'overdue' &&
        (r.trigger === 'meter'
          ? (r.meterPct ?? 0) <= 0.3
          : r.daysUntil >= 0 && r.daysUntil <= horizon) &&
        (!asset.tag || r.assetTag === asset.tag)
    )
    return {
      kind: 'data',
      title: `${rows.length} job${rows.length === 1 ? '' : 's'} approaching for ${scopeLabel}`,
      summary: `Calendar plans due within ${horizon} days, plus usage plans with under 30 % of their interval left.`,
      filter: `due within ${horizon} days · scope: ${scopeLabel}`,
      sql: `schedule() WHERE state<>'overdue' AND (days_until<=${horizon} OR meter_pct<=0.30)`,
      columns: wantsCount ? ['Due'] : ['Asset', 'Task', 'When'],
      rows: wantsCount
        ? [[rows.length]]
        : rows.map((r) => [
            r.assetTag,
            r.title,
            r.trigger === 'meter'
              ? `${Math.round(r.meterRemaining ?? 0)} ${r.meterUnit ?? 'units'} left`
              : r.nextDue
          ])
    }
  }

  /* ------------------------------------------------------------------ compliance */
  if (intent === 'compliance') {
    const win = resolveWindow(q, 90)
    const params: unknown[] = [win.from, win.to]
    let where = 'h.completed_at BETWEEN ? AND ?'
    if (asset.tag) {
      where += ' AND a.tag = ?'
      params.push(asset.tag)
    }
    const stat = db
      .prepare(
        `SELECT COUNT(*) AS n, SUM(h.on_time) AS ok FROM maintenance_history h
         JOIN assets a ON a.id = h.asset_id WHERE ${where}`
      )
      .get(...params) as { n: number; ok: number | null }

    const pct = stat.n > 0 ? Math.round(((stat.ok ?? 0) / stat.n) * 1000) / 10 : 0
    return {
      kind: 'data',
      title: stat.n === 0 ? 'No completions in that window' : `${pct} % on time (${stat.ok ?? 0} of ${stat.n})`,
      summary: `On-time means completed on or before the due point. Window: ${win.label} (${win.from} → ${win.to}), scope: ${scopeLabel}.`,
      filter: `compliance window ${win.label} · scope: ${scopeLabel}`,
      sql: `SELECT COUNT(*), SUM(on_time) FROM maintenance_history WHERE completed_at BETWEEN '${win.from}' AND '${win.to}'${asset.tag ? ` AND asset_tag='${asset.tag}'` : ''}`,
      columns: ['Window', 'Scheduled', 'On time', 'Late', 'Compliance'],
      rows: [[win.label, stat.n, stat.ok ?? 0, stat.n - (stat.ok ?? 0), `${pct} %`]]
    }
  }

  /* ------------------------------------------------------------------ history */
  if (intent === 'history') {
    const win = resolveWindow(q, 90)
    const params: unknown[] = [win.from, win.to]
    let where = 'h.completed_at BETWEEN ? AND ?'
    if (asset.tag) {
      where += ' AND a.tag = ?'
      params.push(asset.tag)
    }
    const rows = db
      .prepare(
        `SELECT h.completed_at, h.completed_by, h.hours, h.on_time, a.tag, p.title
         FROM maintenance_history h
         JOIN assets a ON a.id = h.asset_id
         JOIN pm_plans p ON p.id = h.plan_id
         WHERE ${where}
         ORDER BY h.completed_at DESC, h.id DESC
         LIMIT 50`
      )
      .all(...params) as {
      completed_at: string
      completed_by: string
      hours: number
      on_time: number
      tag: string
      title: string
    }[]

    const hours = Math.round(rows.reduce((s, r) => s + r.hours, 0) * 10) / 10
    return {
      kind: 'data',
      title:
        rows.length === 0
          ? `No completed work for ${scopeLabel} in ${win.label}`
          : `${rows.length} completion${rows.length === 1 ? '' : 's'} for ${scopeLabel}, ${hours} h booked`,
      summary:
        rows.length === 0
          ? `Nothing in maintenance_history between ${win.from} and ${win.to}.`
          : `Most recent first, window ${win.label} (${win.from} → ${win.to}).`,
      filter: `maintenance_history · ${win.label} · scope: ${scopeLabel}`,
      sql: `SELECT completed_at, tag, title, completed_by, on_time FROM maintenance_history WHERE completed_at BETWEEN '${win.from}' AND '${win.to}'${asset.tag ? ` AND tag='${asset.tag}'` : ''} ORDER BY completed_at DESC`,
      columns: wantsCount ? ['Completions'] : ['Completed', 'Asset', 'Task', 'By', 'Result'],
      rows: wantsCount
        ? [[rows.length]]
        : rows.slice(0, 12).map((r) => [
            r.completed_at,
            r.tag,
            r.title,
            r.completed_by,
            r.on_time === 1 ? 'on time' : 'late'
          ])
    }
  }

  /* ------------------------------------------------------------------ asset status */
  if (intent === 'asset' && asset.tag) {
    const a = getAssets(db).find((x) => x.tag === asset.tag)!
    const plans = getSchedule(db).filter((r) => r.assetTag === asset.tag)
    const overdue = plans.filter((p) => p.state === 'overdue').length
    return {
      kind: 'data',
      title: `${a.tag} · ${a.name}`,
      summary: `${a.line} · criticality ${a.criticality} · ${a.runtimeHours.toLocaleString('en-GB')} h runtime${a.cycleCount ? ` · ${a.cycleCount.toLocaleString('en-GB')} cycles` : ''}. ${plans.length} plans, ${overdue} overdue. Next service ${a.nextDue ?? 'not scheduled'}.`,
      filter: `asset ${a.tag} + its plans`,
      sql: `SELECT * FROM assets WHERE tag='${a.tag}' · SELECT * FROM pm_plans WHERE asset_id=${a.id}`,
      columns: ['Task', 'Trigger', 'Next due', 'State', 'Assigned'],
      rows: plans.map((p) => [
        p.title,
        p.trigger === 'meter' ? `${p.meterInterval} ${p.meterUnit}` : `${p.intervalDays} d`,
        p.trigger === 'meter' ? `${Math.round(p.meterRemaining ?? 0)} ${p.meterUnit} left` : p.nextDue,
        p.state,
        p.assignedTo
      ])
    }
  }

  return { kind: 'none', title: '', summary: '', filter: '', sql: '', columns: [], rows: [] }
}

/** True when a question looks like it is asking about stored records rather than guidance. */
export function looksLikeDataQuestion(query: string): boolean {
  const q = query.toLowerCase()
  return (
    /\b(overdue|late|missed|how many|history|complet|done|serviced|compliance|on[-\s]?time|due|upcoming|status|log|last week|last month|this week|this month|last \d+ days)\b/.test(
      q
    ) || /[a-z]{2,4}[- ]?\d{1,2}\b/.test(q)
  )
}

export { resolveWindow, detectIntent, resolveAsset }
