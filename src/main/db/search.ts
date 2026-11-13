import type { Db } from './driver'
import type { TaskRow, SearchAnswer, SearchHit } from '../../shared/types'
import { listTasks, listMachines } from './tasks'

/**
 * Ctrl+K search over the work-order model.
 *
 * Two kinds of question arrive here, and they are answered differently:
 *
 * - **"Where is it?"** — a tag, a machine, a person, part of a task title. Answered by ranking rows.
 * - **"What is late / blocked / due this week?"** — a question about a set of jobs. Answered by a filter,
 *   and the filter is shown to the user, because an answer nobody can check is a guess with better
 *   formatting.
 *
 * There is no language model behind this and the panel says so. Every answer is a SQL-shaped read of
 * this factory's own rows, and the reason each row matched is shown next to it.
 */

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

const tokens = (q: string): string[] =>
  q
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 0)

const INTENTS: { test: RegExp; label: string; pick: (t: TaskRow) => boolean }[] = [
  {
    test: /\boverdue\b|\blate\b|\bbehind\b|\bmissed\b/,
    label: 'late jobs — planned finish has passed and the job is not completed',
    pick: (t) => t.overdue
  },
  {
    test: /\bdelayed\b|\bblocked\b|\bwaiting\b|\bstuck\b/,
    label: 'delayed jobs — a reason has been recorded',
    pick: (t) => t.status === 'delayed' || Boolean(t.delayReason)
  },
  {
    test: /\bin progress\b|\bstarted\b|\bongoing\b/,
    label: 'jobs in progress',
    pick: (t) => t.status === 'in_progress'
  },
  {
    test: /\bnot started\b|\bpending\b|\bplanned\b/,
    label: 'jobs not started',
    pick: (t) => t.status === 'not_started'
  },
  {
    test: /\bcompleted\b|\bdone\b|\bfinished\b/,
    label: 'completed jobs',
    pick: (t) => t.status === 'completed'
  },
  {
    test: /\bhigh priority\b|\burgent\b|\bcritical\b/,
    label: 'high-priority jobs',
    pick: (t) => t.priority === 'high'
  }
]

export function search(db: Db, query: string): SearchAnswer {
  const q = query.trim()
  if (q.length === 0) {
    return { hits: [], filter: 'nothing typed yet', reading: '', answered: false }
  }

  const tasks = listTasks(db)
  const machines = listMachines(db)

  // ---- a question about a set of jobs -------------------------------------
  const intent = INTENTS.find((i) => i.test.test(q.toLowerCase()))
  if (intent) {
    const matched = tasks.filter(intent.pick)
    const unassigned = matched.filter((t) => t.technicianId == null).length
    return {
      hits: matched.slice(0, 24).map((t) => ({
        kind: 'task' as const,
        id: t.id,
        label: `${t.machineCode} · ${t.title}`,
        sub: `${t.technicianName ?? 'unassigned'} · planned finish ${t.plannedEnd}${t.delayReason ? ` · ${t.delayReason}` : ''}`,
        score: 1,
        reason: 'matches the filter',
        task: t
      })),
      filter: intent.label,
      reading: `${matched.length} of ${tasks.length} jobs${unassigned > 0 ? `, ${unassigned} without a technician` : ''}`,
      answered: true
    }
  }

  // ---- a lookup ------------------------------------------------------------
  const qTokens = tokens(q)
  const qNorm = norm(q)
  const hits: SearchHit[] = []

  for (const m of machines) {
    let score = 0
    const reasons: string[] = []
    if (norm(m.code) === qNorm) {
      score += 100
      reasons.push('machine code')
    } else if (norm(m.code).startsWith(qNorm) && qNorm.length >= 2) {
      score += 60
      reasons.push('machine code starts with that')
    }
    if (m.name.toLowerCase().includes(q.toLowerCase())) {
      score += 40
      reasons.push('machine name')
    }
    if (m.line.toLowerCase().includes(q.toLowerCase())) {
      score += 15
      reasons.push(m.line)
    }
    if (score === 0 && qTokens.length > 0 && qTokens.every((t) => norm(`${m.code} ${m.name} ${m.line}`).includes(t))) {
      score += 10
      reasons.push('all words found')
    }
    if (score > 0) {
      const mine = tasks.filter((t) => t.machineId === m.id)
      const open = mine.filter((t) => t.status !== 'completed').length
      hits.push({
        kind: 'machine',
        id: m.id,
        label: `${m.code} · ${m.name}`,
        sub: `${m.line} · ${mine.length} job${mine.length === 1 ? '' : 's'}, ${open} open`,
        score,
        reason: reasons.join(', ')
      })
    }
  }

  for (const t of tasks) {
    let score = 0
    const reasons: string[] = []
    if (norm(t.machineCode) === qNorm) {
      score += 50
      reasons.push('its machine')
    }
    if (t.title.toLowerCase().includes(q.toLowerCase())) {
      score += 45
      reasons.push('task title')
    }
    if (t.technicianName && t.technicianName.toLowerCase().includes(q.toLowerCase())) {
      score += 35
      reasons.push('technician')
    }
    if (t.categoryName && t.categoryName.toLowerCase().includes(q.toLowerCase())) {
      score += 20
      reasons.push('category')
    }
    if (score === 0 && qTokens.length > 0) {
      const hay = norm(
        `${t.machineCode} ${t.machineName} ${t.title} ${t.technicianName ?? ''} ${t.categoryName ?? ''} ${t.remarks ?? ''}`
      )
      if (qTokens.every((tok) => hay.includes(tok))) {
        score += 12
        reasons.push('all words found')
      }
    }
    if (score > 0) {
      if (t.overdue) score += 8
      hits.push({
        kind: 'task',
        id: t.id,
        label: `${t.machineCode} · ${t.title}`,
        sub: `${t.technicianName ?? 'unassigned'} · ${t.status.replace('_', ' ')}${t.overdue ? ' · late' : ''} · planned finish ${t.plannedEnd}`,
        score,
        reason: reasons.join(', '),
        task: t
      })
    }
  }

  hits.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
  const top = hits.slice(0, 24)
  return {
    hits: top,
    filter: `looked for "${q}" in machine codes, machine names, lines, task titles, technicians, categories and remarks`,
    reading: `${top.length} result${top.length === 1 ? '' : 's'}${hits.length > top.length ? ` of ${hits.length}` : ''} across ${machines.length} machines and ${tasks.length} jobs`,
    answered: false
  }
}
