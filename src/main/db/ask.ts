import type { Db } from './driver'
import type { AskAnswer, LookupHit, ScheduleRow } from '../../shared/types'
import { getAssets, getSchedule } from './maintenance'
import { stockAnswer } from './parts'
import { addDays, isoOf, mondayOf, monthBounds, todayIso } from '../lib/dates'

/**
 * "Ask the database" — natural-language questions answered from real rows.
 *
 * Deliberately not a language model: the question is parsed into an intent, a machine scope and a
 * time window, then a parameterised query runs. The answer carries the filter description and the
 * SQL, so every number can be reproduced by hand. Numbers come from the same query functions the
 * UI uses, which is what stops the assistant disagreeing with the screen.
 */

type Intent = 'overdue' | 'due' | 'history' | 'compliance' | 'asset' | 'events' | 'aggregate' | 'stock'

interface Window {
  from: string
  to: string
  label: string
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function iso(d: Date): string {
  return isoOf(d)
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
    const bounds = monthBounds(today.getUTCFullYear(), today.getUTCMonth() - 1)
    return { from: bounds.from, to: bounds.to, label: 'last month' }
  }
  if (/\bthis month\b/.test(q)) {
    const bounds = monthBounds(today.getUTCFullYear(), today.getUTCMonth())
    return { from: bounds.from, to: iso(today), label: 'this month' }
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
  // Asked before anything else: "why was the ram guide deferred?" is a question about the event trail,
  // not about completions. It needs an explicit planning word, so "why is the spindle noisy?" still
  // falls through to the guide search instead of returning an empty table.
  if (/\b(deferred?|deferrals?|postpon\w*|reschedul\w*|skipped?|skips?|reasons?|audit|trail|event log)\b/.test(q)) {
    return 'events'
  }
  // Stock questions before everything else: "do we have the filter?" is not a request for the
  // procedure, and answering it with a guide would be the most annoying possible reply.
  if (/\b(parts?|spares?|stock|inventory|on hand|reorder|low stock|do we have|out of)\b/.test(q)) {
    return 'stock'
  }
  // Ranking questions before the plain list questions: "top machines by overdue hours" is an
  // aggregation, even though it contains the word overdue.
  if (
    /\b(top|most|highest|worst|best|ranking?|rank|average|avg|mean|who (?:completed|did|completes|does the most)|per (?:machine|asset|technician|tech|line|task)s?)\b/.test(
      q
    )
  ) {
    return 'aggregate'
  }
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

  // Filters people actually type: "overdue on line B", "critical jobs this week".
  const lineFilter = q.match(/\bline\s+([a-c])\b/)?.[1]?.toUpperCase() ?? null
  const criticalOnly = /\bcritical only\b|\bonly critical\b|\bcritical jobs\b/.test(q)
  const filterNote = [lineFilter ? `line ${lineFilter}` : null, criticalOnly ? 'criticality critical' : null]
    .filter(Boolean)
    .join(' · ')
  const passesFilters = (row: ScheduleRow): boolean =>
    (!lineFilter || row.line.toUpperCase().includes(lineFilter)) && (!criticalOnly || row.criticality === 'critical')

  /* ------------------------------------------------------------------ overdue */
  if (intent === 'overdue') {
    const rows = getSchedule(db).filter(
      (r) => r.state === 'overdue' && (!asset.tag || r.assetTag === asset.tag) && passesFilters(r)
    )
    const hours = Math.round(rows.reduce((s, r) => s + r.estHours, 0) * 10) / 10
    return {
      kind: 'data',
      title: rows.length === 0 ? `Nothing overdue for ${scopeLabel}` : `${rows.length} job${rows.length === 1 ? '' : 's'} overdue — ${hours} h of work`,
      summary:
        rows.length === 0
          ? `No plan is past its due point as of ${today}.`
          : `Measured against today (${today}). Usage-triggered plans count as overdue only when the machine counter has passed the threshold.`,
      filter: `state = overdue · scope: ${scopeLabel}${filterNote ? ` · ${filterNote}` : ''} · as of ${today}`,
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
        (!asset.tag || r.assetTag === asset.tag) &&
        passesFilters(r)
    )
    return {
      kind: 'data',
      title: `${rows.length} job${rows.length === 1 ? '' : 's'} approaching for ${scopeLabel}`,
      summary: `Calendar plans due within ${horizon} days, plus usage plans with under 30 % of their interval left.`,
      filter: `due within ${horizon} days · scope: ${scopeLabel}${filterNote ? ` · ${filterNote}` : ''}`,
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

  /* ------------------------------------------------------------------ event trail */
  if (intent === 'events') {
    const win = resolveWindow(q, 90)
    const kind = /\b(skip|skipped|skipping|skips)\b/.test(q)
      ? 'skip'
      : /\b(defer|deferred|deferral|deferrals|postpon\w*|reschedul\w*)\b/.test(q)
        ? 'defer'
        : /\b(reading|readings|meter|meters)\b/.test(q)
          ? 'meter'
          : null

    const params: unknown[] = [win.from, win.to]
    let where = 'e.at BETWEEN ? AND ?'
    if (kind) {
      where += ' AND e.kind = ?'
      params.push(kind)
    }
    if (asset.tag) {
      where += ' AND a.tag = ?'
      params.push(asset.tag)
    }

    const rows = db
      .prepare(
        `SELECT e.at, e.kind, e.by_user, e.reason, e.detail, a.tag, p.title
         FROM maintenance_events e
         JOIN assets a ON a.id = e.asset_id
         LEFT JOIN pm_plans p ON p.id = e.plan_id
         WHERE ${where}
         ORDER BY e.at DESC, e.id DESC
         LIMIT 50`
      )
      .all(...params) as {
      at: string
      kind: string
      by_user: string
      reason: string | null
      detail: string | null
      tag: string
      title: string | null
    }[]

    const tally = new Map<string, number>()
    for (const r of rows) {
      if (r.reason && (r.kind === 'defer' || r.kind === 'skip')) {
        tally.set(r.reason, (tally.get(r.reason) ?? 0) + 1)
      }
    }
    const top = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]
    const noun = kind === 'defer' ? 'deferral' : kind === 'skip' ? 'skip' : kind === 'meter' ? 'reading' : 'recorded action'
    const plural = `${noun}${rows.length === 1 ? '' : 's'}`

    return {
      kind: 'data',
      title:
        rows.length === 0
          ? `No ${plural} for ${scopeLabel} in ${win.label}`
          : `${rows.length} ${plural} for ${scopeLabel}`,
      summary:
        rows.length === 0
          ? `Nothing in the event trail between ${win.from} and ${win.to}. Actions are recorded from the release that introduced the trail onwards — completions before that live only in the completion history.`
          : [
              top ? `Most common reason: ${top[0]} (${top[1]}×).` : null,
              `Window ${win.label} (${win.from} → ${win.to}).`,
              'Deferrals move a date, skips leave the job overdue, and both need a reason.'
            ]
              .filter(Boolean)
              .join(' '),
      filter: `maintenance_events · ${kind ?? 'any action'} · ${win.label} · scope: ${scopeLabel}`,
      sql: `SELECT at, kind, by_user, reason, detail FROM maintenance_events e JOIN assets a ON a.id=e.asset_id WHERE at BETWEEN '${win.from}' AND '${win.to}'${kind ? ` AND kind='${kind}'` : ''}${asset.tag ? ` AND a.tag='${asset.tag}'` : ''} ORDER BY at DESC`,
      columns: wantsCount ? ['Events'] : ['Date', 'Asset', 'Action', 'By', 'Reason', 'Detail'],
      rows: wantsCount
        ? [[rows.length]]
        : rows.slice(0, 12).map((r) => [
            r.at,
            r.tag,
            r.kind,
            r.by_user,
            r.reason ?? '—',
            r.detail ?? '—'
          ])
    }
  }

  /* ------------------------------------------------------------------ spares */
  if (intent === 'stock') {
    const answer = stockAnswer(db, q, asset.tag)
    const low = answer.parts.filter((p) => p.low).length

    return {
      kind: 'data',
      title:
        answer.parts.length === 0
          ? `Nothing in the store matches "${query.trim().slice(0, 40)}"`
          : `${answer.parts.length} part${answer.parts.length === 1 ? '' : 's'} · ${low} below the reorder point`,
      summary:
        answer.parts.length === 0
          ? `The store holds ${answer.totalCount} parts; ${answer.lowCount} of them are at or below their reorder point. Try a part code (FILT-100) or a word from the name.`
          : [
              answer.neededBy.length > 0 ? `Needed by: ${answer.neededBy.slice(0, 3).join('; ')}.` : null,
              `Stock across ${answer.totalCount} parts, ${answer.lowCount} at or below the reorder point.`
            ]
              .filter(Boolean)
              .join(' '),
      filter: `parts${asset.tag ? ` · plans on ${asset.tag}` : ''}`,
      sql: `SELECT code, name, on_hand, min_qty, location FROM parts ORDER BY code`,
      columns: ['Code', 'Part', 'On hand', 'Reorder at', 'Location', 'Status'],
      rows: answer.parts.map((p) => [
        p.code,
        p.name,
        `${p.onHand} ${p.unit}`,
        p.minQty,
        p.location ?? '—',
        p.low ? 'LOW' : 'ok'
      ])
    }
  }

  /* ------------------------------------------------------------------ rankings */
  if (intent === 'aggregate') {
    const win = resolveWindow(q, 90)
    const limitMatch = q.match(/\btop\s+(\d{1,2})\b/)
    const limit = Math.min(Math.max(Number(limitMatch?.[1] ?? 5), 1), 25)
    const round1 = (n: number) => Math.round(n * 10) / 10

    // Who is doing the work
    if (/\b(technicians?|tech|who (?:completed|did|completes|does the most))\b/.test(q)) {
      const rows = db
        .prepare(
          `SELECT h.completed_by AS who, COUNT(*) AS jobs, SUM(h.hours) AS hours, SUM(h.on_time) AS onTime
           FROM maintenance_history h
           WHERE h.completed_at BETWEEN ? AND ?
           GROUP BY h.completed_by
           ORDER BY jobs DESC, hours DESC
           LIMIT ?`
        )
        .all(win.from, win.to, limit) as { who: string; jobs: number; hours: number; onTime: number }[]

      const total = rows.reduce((s, r) => s + r.jobs, 0)
      const top = rows[0]
      return {
        kind: 'data',
        title:
          rows.length === 0
            ? `No completions recorded in ${win.label}`
            : `${rows.length} technician${rows.length === 1 ? '' : 's'} recorded ${total} job${total === 1 ? '' : 's'} in ${win.label}`,
        summary: top
          ? `${top.who} leads with ${top.jobs} completions and ${round1(top.hours)} h booked. Ranked by jobs completed, then hours.`
          : `Nothing in maintenance_history between ${win.from} and ${win.to}.`,
        filter: `maintenance_history grouped by technician · ${win.label}`,
        sql: `SELECT completed_by, COUNT(*), SUM(hours) FROM maintenance_history WHERE completed_at BETWEEN '${win.from}' AND '${win.to}' GROUP BY completed_by ORDER BY COUNT(*) DESC LIMIT ${limit}`,
        columns: ['Technician', 'Jobs', 'Hours', 'On time %'],
        rows: rows.map((r) => [
          r.who,
          r.jobs,
          round1(r.hours),
          r.jobs > 0 ? round1((r.onTime / r.jobs) * 100) : 0
        ])
      }
    }

    // How long tasks actually take
    if (/\b(hours?|time)\b/.test(q) && /\b(tasks?|codes?|plans?|jobs?)\b/.test(q)) {
      const rows = db
        .prepare(
          `SELECT p.task_code AS code, p.title, COUNT(*) AS n, AVG(h.hours) AS avgHours, SUM(h.hours) AS total
           FROM maintenance_history h
           JOIN pm_plans p ON p.id = h.plan_id
           WHERE h.completed_at BETWEEN ? AND ?
           GROUP BY p.id
           ORDER BY avgHours DESC
           LIMIT ?`
        )
        .all(win.from, win.to, limit) as { code: string; title: string; n: number; avgHours: number; total: number }[]

      const top = rows[0]
      return {
        kind: 'data',
        title:
          rows.length === 0
            ? `No completions recorded in ${win.label}`
            : `Average time per task in ${win.label} — slowest ${rows.length}`,
        summary: top
          ? `${top.code} ${top.title} averages ${round1(top.avgHours)} h over ${top.n} completions. Estimates that are consistently off are how a schedule stops being believable.`
          : `Nothing in maintenance_history between ${win.from} and ${win.to}.`,
        filter: `maintenance_history grouped by plan · ${win.label}`,
        sql: `SELECT task_code, COUNT(*), AVG(hours) FROM maintenance_history JOIN pm_plans ON pm_plans.id = plan_id WHERE completed_at BETWEEN '${win.from}' AND '${win.to}' GROUP BY plan_id ORDER BY AVG(hours) DESC LIMIT ${limit}`,
        columns: ['Task code', 'Task', 'Completions', 'Avg hours', 'Total hours'],
        rows: rows.map((r) => [r.code, r.title, r.n, round1(r.avgHours), round1(r.total)])
      }
    }

    // Which task keeps coming back late
    if (/\b(tasks?|codes?)\b/.test(q) && /\b(late|missed)\b/.test(q)) {
      const rows = db
        .prepare(
          `SELECT p.task_code AS code, p.title, COUNT(*) AS n, SUM(CASE WHEN h.on_time = 0 THEN 1 ELSE 0 END) AS late
           FROM maintenance_history h
           JOIN pm_plans p ON p.id = h.plan_id
           WHERE h.completed_at BETWEEN ? AND ?
           GROUP BY p.id
           HAVING late > 0
           ORDER BY late DESC, n DESC
           LIMIT ?`
        )
        .all(win.from, win.to, limit) as { code: string; title: string; n: number; late: number }[]

      const top = rows[0]
      return {
        kind: 'data',
        title:
          rows.length === 0
            ? `Nothing was completed late in ${win.label}`
            : `${rows.length} task${rows.length === 1 ? '' : 's'} completed late in ${win.label}`,
        summary: top
          ? `Worst record: ${top.code} ${top.title} — ${top.late} of ${top.n} completions late (${round1((top.late / top.n) * 100)} %). Ranked by late completions.`
          : `Every completion between ${win.from} and ${win.to} was on time.`,
        filter: `maintenance_history joined to pm_plans, tasks with late completions · ${win.label}`,
        sql: `SELECT task_code, COUNT(*), SUM(CASE WHEN on_time=0 THEN 1 ELSE 0 END) AS late FROM maintenance_history JOIN pm_plans ON pm_plans.id = plan_id WHERE completed_at BETWEEN '${win.from}' AND '${win.to}' GROUP BY plan_id HAVING late > 0 ORDER BY late DESC LIMIT ${limit}`,
        columns: ['Task code', 'Task', 'Completions', 'Late', 'Late %'],
        rows: rows.map((r) => [r.code, r.title, r.n, r.late, round1((r.late / r.n) * 100)])
      }
    }

    // Where the overdue work sits, by machine or by line
    const overdue = getSchedule(db).filter(
      (r) => r.state === 'overdue' && (!asset.tag || r.assetTag === asset.tag)
    )
    const byLine = /\bline\b/.test(q)
    const groups = new Map<string, { jobs: number; hours: number }>()
    for (const r of overdue) {
      const key = byLine ? r.line : r.assetTag
      const g = groups.get(key) ?? { jobs: 0, hours: 0 }
      g.jobs += 1
      g.hours += r.estHours
      groups.set(key, g)
    }
    const ranked = [...groups.entries()]
      .sort((a, b) => b[1].jobs - a[1].jobs || b[1].hours - a[1].hours)
      .slice(0, limit)
    const top = ranked[0]

    return {
      kind: 'data',
      title:
        ranked.length === 0
          ? `No overdue work for ${scopeLabel}`
          : `Overdue work by ${byLine ? 'line' : 'machine'} — top ${ranked.length} of ${groups.size}`,
      summary: top
        ? `${top[0]} carries the most: ${top[1].jobs} job${top[1].jobs === 1 ? '' : 's'}, ${round1(top[1].hours)} h. Ranked by overdue jobs, then by hours.`
        : `Nothing past its due point as of ${today}.`,
      filter: `schedule() WHERE state='overdue' grouped by ${byLine ? 'line' : 'asset'} · scope: ${scopeLabel}`,
      sql: `schedule() WHERE state='overdue' GROUP BY ${byLine ? 'line' : 'asset_tag'} ORDER BY COUNT(*) DESC LIMIT ${limit}`,
      columns: [byLine ? 'Line' : 'Asset', 'Overdue jobs', 'Overdue hours'],
      rows: ranked.map(([key, g]) => [key, g.jobs, round1(g.hours)])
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
    /(?:\b(overdue|late|missed|how many|history|complet|done|serviced|compliance|on[-\s]?time|due|upcoming|status|log|deferred?|deferrals?|skipped?|reason|audit|top|most|worst|average|avg|per machine|per line|per technician|last week|last month|this week|this month|last \d+ days)\b)/.test(
      q
    ) || /[a-z]{2,4}[- ]?\d{1,2}\b/.test(q)
  )
}

export { resolveWindow, detectIntent, resolveAsset }

/* ------------------------------------------------------------------ navigation */

/**
 * Find things by name so the palette can be a launcher, not only a question box.
 *
 * Typing a tag or a task name should take a technician to that row: searching for "CNC-02" and being
 * told "no guide section matches" is the kind of dead end that teaches people not to use search.
 */
export function lookupEntities(db: Db, query: string, limit = 6): LookupHit[] {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return []

  // "cnc 01" and "cnc-01" should both find CNC-01.
  const keyOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const tagQuery = keyOf(q)

  const scored: (LookupHit & { score: number })[] = []

  for (const a of getAssets(db)) {
    let score = 0
    if (keyOf(a.tag) === tagQuery) score = 100
    else if (tagQuery.length >= 2 && keyOf(a.tag).startsWith(tagQuery)) score = 80
    else if (a.name.toLowerCase().includes(q)) score = 60
    else if (a.line.toLowerCase().includes(q)) score = 40
    if (score > 0) {
      scored.push({
        kind: 'asset',
        id: a.id,
        assetTag: a.tag,
        label: `${a.tag} · ${a.name}`,
        detail: `${a.line} · ${a.state === 'due-soon' ? 'due soon' : a.state}`,
        score
      })
    }
  }

  for (const p of getSchedule(db)) {
    let score = 0
    if (p.title.toLowerCase().includes(q)) score = 55
    else if (keyOf(p.assetTag).startsWith(tagQuery) && tagQuery.length >= 2) score = 35
    if (score > 0) {
      scored.push({
        kind: 'plan',
        id: p.planId,
        assetTag: p.assetTag,
        label: p.title,
        detail: `${p.assetTag} · ${p.state === 'due-soon' ? 'due soon' : p.state} · ${p.assignedTo}`,
        score
      })
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
    .slice(0, limit)
    .map(({ score: _score, ...hit }) => hit)
}
