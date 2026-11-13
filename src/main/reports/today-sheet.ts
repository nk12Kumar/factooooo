import type { MaintenanceSummary, ScheduleRow } from '../../shared/types'

/**
 * The printable shift sheet.
 *
 * Built as a self-contained HTML document rather than a screen with print styles, so what gets
 * printed does not depend on the window size, the theme, or whether a panel happened to be scrolled.
 * Black on white, because it is going on paper and into a folder.
 */

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** dd Mon yyyy from an ISO date, without pulling in a date library for one format. */
export function sheetDate(iso: string): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return `${String(d).padStart(2, '0')} ${months[m - 1]} ${y}`
}

function urgency(row: ScheduleRow): string {
  if (row.state === 'overdue') return row.trigger === 'meter' ? 'OVERDUE (usage)' : 'OVERDUE'
  if (row.trigger === 'meter') return 'DUE SOON (usage)'
  if (row.daysUntil === 0) return 'DUE TODAY'
  if (row.daysUntil === 1) return 'DUE TOMORROW'
  return `IN ${row.daysUntil} DAYS`
}

function duePoint(row: ScheduleRow): string {
  if (row.trigger === 'meter') {
    const left = Math.round(row.meterRemaining ?? 0)
    return `${left.toLocaleString('en-GB')} ${row.meterUnit ?? 'units'} ${left < 0 ? 'over' : 'left'}`
  }
  return sheetDate(row.nextDue)
}

export function buildTodaySheet(input: {
  rows: ScheduleRow[]
  summary: MaintenanceSummary | null
  technician: string
  horizon: number
  generatedAt?: string
}): string {
  const { rows, summary, technician, horizon } = input
  const today = summary?.today ?? ''
  const generated = input.generatedAt ?? new Date().toISOString()
  const overdue = rows.filter((r) => r.state === 'overdue').length
  const hours = Math.round(rows.reduce((s, r) => s + r.estHours, 0) * 10) / 10

  const body = rows
    .map(
      (r, i) => `
      <tr class="${r.state === 'overdue' ? 'over' : ''}">
        <td class="num">${i + 1}</td>
        <td class="tag">${esc(r.assetTag)}</td>
        <td>
          <div class="task">${esc(r.title)}</div>
          <div class="meta">${esc(r.assetName)} · ${esc(r.line)} · ${esc(r.assignedTo)} · ${r.estHours} h</div>
        </td>
        <td class="when">${esc(duePoint(r))}<div class="meta">${esc(urgency(r))}</div></td>
        <td class="box"></td>
      </tr>`
    )
    .join('')

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<title>Shift sheet — ${esc(sheetDate(today))}</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #101418; margin: 0; font-size: 11px; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #101418; padding-bottom: 6px; }
  h1 { font-size: 17px; margin: 0; letter-spacing: 0.01em; }
  .sub { font-size: 10.5px; color: #4a545e; margin-top: 2px; }
  .right { text-align: right; font-size: 10.5px; color: #4a545e; }
  .kpis { display: flex; gap: 22px; margin: 10px 0 12px; }
  .kpi b { display: block; font-size: 16px; }
  .kpi span { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.08em; color: #5b666f; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: 0.09em; color: #5b666f;
       border-bottom: 1px solid #b9c2ca; padding: 4px 6px; }
  td { border-bottom: 1px solid #dfe4e9; padding: 6px; vertical-align: top; }
  tr.over td { background: #fdf3f2; }
  .num { width: 22px; color: #7b858e; }
  .tag { width: 68px; font-weight: 600; font-family: Consolas, monospace; }
  .when { width: 118px; }
  .task { font-weight: 600; }
  .meta { color: #6b757e; font-size: 9.5px; margin-top: 1px; }
  .box { width: 26px; }
  .box::before { content: ""; display: block; width: 12px; height: 12px; border: 1px solid #8d979f; border-radius: 2px; }
  footer { margin-top: 14px; display: flex; justify-content: space-between; font-size: 9px; color: #6b757e; border-top: 1px solid #dfe4e9; padding-top: 6px; }
  .note { margin-top: 8px; font-size: 9px; color: #6b757e; }
</style></head>
<body>
  <header>
    <div>
      <h1>Shift sheet — planned maintenance</h1>
      <div class="sub">${esc(sheetDate(today))} · ${horizon === 0 ? 'overdue work only' : `overdue plus the next ${horizon} days`}</div>
    </div>
    <div class="right">Technician: <b>${esc(technician)}</b><br />Generated ${esc(generated.slice(0, 16).replace('T', ' '))}</div>
  </header>

  <div class="kpis">
    <div class="kpi"><b>${rows.length}</b><span>jobs on sheet</span></div>
    <div class="kpi"><b>${overdue}</b><span>overdue</span></div>
    <div class="kpi"><b>${hours} h</b><span>estimated work</span></div>
    <div class="kpi"><b>${summary ? `${summary.compliance90} %` : '—'}</b><span>on time · 90 days</span></div>
  </div>

  <table>
    <thead><tr><th>#</th><th>Asset</th><th>Task</th><th>Due</th><th>Done</th></tr></thead>
    <tbody>${body || '<tr><td colspan="5" style="padding:18px;text-align:center;color:#6b757e">Nothing due in this window.</td></tr>'}</tbody>
  </table>

  <p class="note">Estimates are planned hours, not measured. Rows highlighted in red are past their due point.
  Write the completion in the app so the history and the audit trail stay complete — this sheet is the paper copy, not the record.</p>

  <footer>
    <span>Factooooo · planned maintenance workspace</span>
    <span>Sheet for ${esc(sheetDate(today))}</span>
  </footer>
</body></html>`
}
