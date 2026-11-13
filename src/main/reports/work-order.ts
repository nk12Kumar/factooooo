import type { TaskRow } from '../../shared/types'

/**
 * One work order on one sheet of paper.
 *
 * Designed for the person holding a spanner, not for a manager: machine and task at the top, the dates
 * and the technician, the parts to collect from the store, room to write, and a signature line. It is
 * a companion to the app, not a replacement for it — the note at the bottom says so.
 */

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const shortDate = (iso: string | null): string => {
  if (!iso) return '________________'
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return `${String(d).padStart(2, '0')} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`
}

/** "1 pc" but "4 pcs" — a sheet that says "1 pcs" looks like it was written by a machine that did not care. */
const amount = (n: number, unit: string): string => `${n} ${unit === 'pcs' && n === 1 ? 'pc' : unit}`

const statusLabel = (status: TaskRow['status']): string =>
  status === 'not_started'
    ? 'Not started'
    : status === 'in_progress'
      ? 'In progress'
      : status === 'completed'
        ? 'Completed'
        : 'Delayed'

export function buildWorkOrderHtml(task: TaskRow, technician: string): string {
  const parts = task.parts
    .map(
      (p) => `
      <tr>
        <td class="mono">${esc(p.code)}</td>
        <td>${esc(p.name)}</td>
        <td class="mono r">${esc(amount(p.qty, p.unit))}</td>
        <td class="mono r">${esc(amount(p.onHand, p.unit))}</td>
        <td class="box"></td>
      </tr>`
    )
    .join('')

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>Work order ${esc(task.machineCode)} — ${esc(task.title)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #0f172a; margin: 0; font-size: 11px; }
  header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 7px; }
  .tag { font-family: Consolas, monospace; font-size: 22px; font-weight: 700; letter-spacing: 0.03em; }
  h1 { font-size: 15px; margin: 3px 0 0; }
  .muted { color: #64748b; font-size: 10px; }
  .right { text-align: right; font-size: 10px; color: #475569; }
  .status { display: inline-block; margin-top: 4px; padding: 2px 6px; border: 1px solid #94a3b8; border-radius: 3px;
            font-size: 9px; text-transform: uppercase; letter-spacing: 0.08em; }
  table.dates { width: 100%; border-collapse: collapse; margin-top: 12px; }
  table.dates th, table.dates td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  table.dates th { background: #f1f5f9; font-size: 9px; text-transform: uppercase; letter-spacing: 0.08em; color: #475569; width: 25%; }
  .value { font-family: Consolas, monospace; }
  h2 { font-size: 11px; margin: 14px 0 5px; }
  table.parts { width: 100%; border-collapse: collapse; }
  table.parts th { text-align: left; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b;
                   border-bottom: 1px solid #cbd5e1; padding: 3px 5px; }
  table.parts td { border-bottom: 1px solid #e2e8f0; padding: 5px; vertical-align: middle; }
  .mono { font-family: Consolas, monospace; }
  .r { text-align: right; }
  .box { width: 24px; }
  .box::before { content: ""; display: block; width: 12px; height: 12px; border: 1px solid #94a3b8; border-radius: 2px; }
  .lines { margin-top: 10px; }
  .line { border-bottom: 1px solid #cbd5e1; height: 22px; }
  .sign { display: flex; gap: 26px; margin-top: 18px; }
  .sign div { flex: 1; border-top: 1px solid #0f172a; padding-top: 4px; font-size: 9px; color: #475569; }
  footer { margin-top: 14px; border-top: 1px solid #e2e8f0; padding-top: 5px; font-size: 8.5px; color: #64748b; }
</style></head>
<body>
  <header>
    <div>
      <div class="tag">${esc(task.machineCode)}</div>
      <h1>${esc(task.title)}</h1>
      <div class="muted">${esc(task.machineName)} · ${esc(task.line)}${task.categoryName ? ` · ${esc(task.categoryName)}` : ''}</div>
    </div>
    <div class="right">
      Work order · ${esc(String(task.id))}<br />
      Priority: <b>${esc(task.priority)}</b><br />
      <span class="status">${esc(task.overdue ? 'Overdue' : statusLabel(task.status))}</span>
    </div>
  </header>

  <table class="dates">
    <tr>
      <th>Planned start</th><td class="value">${esc(shortDate(task.plannedStart))}</td>
      <th>Actual start</th><td class="value">${esc(shortDate(task.actualStart))}</td>
    </tr>
    <tr>
      <th>Planned finish</th><td class="value">${esc(shortDate(task.plannedEnd))}</td>
      <th>Actual finish</th><td class="value">${esc(shortDate(task.actualEnd))}</td>
    </tr>
    <tr>
      <th>Assigned to</th><td class="value">${esc(task.technicianName ?? 'unassigned')}</td>
      <th>Progress</th><td class="value">${task.progress} %</td>
    </tr>
  </table>

  ${task.description ? `<h2>What has to be done</h2><div>${esc(task.description)}</div>` : ''}
  ${task.delayReason ? `<h2>Why it is delayed</h2><div>${esc(task.delayReason)}</div>` : ''}

  <h2>Parts to collect from the store</h2>
  <table class="parts">
    <thead><tr><th>Code</th><th>Part</th><th class="r">Needed</th><th class="r">In stock</th><th>Taken</th></tr></thead>
    <tbody>${parts || '<tr><td colspan="5" style="padding:8px;color:#64748b">No parts recorded for this job.</td></tr>'}</tbody>
  </table>

  <h2>Work notes</h2>
  <div class="lines">
    <div class="line"></div><div class="line"></div><div class="line"></div><div class="line"></div>
  </div>

  <div class="sign">
    <div>Technician signature and date</div>
    <div>Supervisor check</div>
  </div>

  <footer>
    Factooooo · maintenance management · printed for ${esc(technician)}.
    Write the outcome in the app so the record stays complete — this sheet is the paper copy, not the record.
  </footer>
</body></html>`
}
