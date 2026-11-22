import ExcelJS from 'exceljs'
import { Buffer } from 'node:buffer'
import type { MonthlyReport } from '../db/report'

/**
 * Report files.
 *
 * A PDF for the meeting and a spreadsheet for the person who wants to sort it themselves. Both come
 * from the same MonthlyReport object, so the two exports can never disagree with each other or with
 * the screen.
 */

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const shortDate = (iso: string | null): string => {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return `${String(d).padStart(2, '0')} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`
}

/* ------------------------------------------------------------------ PDF (via print) */

export function buildReportHtml(report: MonthlyReport, technician: string): string {
  const rows = report.tasks
    .map(
      (t) => `
      <tr class="${t.overdue ? 'over' : ''}">
        <td class="num">${esc(t.machineCode)}</td>
        <td>${esc(t.title)}</td>
        <td>${esc(t.technicianName ?? '—')}</td>
        <td class="num">${esc(shortDate(t.plannedEnd))}</td>
        <td class="num">${esc(shortDate(t.actualEnd))}</td>
        <td class="num">${t.progress}%</td>
        <td>${esc(t.overdue ? 'Overdue' : t.status.replace('_', ' '))}</td>
      </tr>`
    )
    .join('')

  const technicianRows = report.technicians
    .map(
      (t) => `
      <tr>
        <td>${esc(t.name)}</td>
        <td class="num">${t.total}</td>
        <td class="num">${t.completed}</td>
        <td class="num">${t.onTime}</td>
        <td class="num">${t.overdue}</td>
        <td class="num">${t.open}</td>
        <td class="num">${t.completionPct}%</td>
      </tr>`
    )
    .join('')

  const machineRows = report.machines
    .map(
      (m) => `
      <tr>
        <td class="num">${esc(m.code)}</td>
        <td>${esc(m.name)}</td>
        <td class="num">${m.total}</td>
        <td class="num">${m.completed}</td>
        <td class="num">${m.overdue}</td>
        <td class="num">${m.completionPct}%</td>
      </tr>`
    )
    .join('')

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>Maintenance report — ${esc(report.label)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #0f172a; margin: 0; font-size: 10.5px; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 6px; }
  h1 { font-size: 16px; margin: 0; }
  .sub { font-size: 10px; color: #475569; margin-top: 2px; }
  .right { text-align: right; font-size: 10px; color: #475569; }
  .kpis { display: flex; gap: 20px; margin: 10px 0 12px; }
  .kpi b { display: block; font-size: 15px; }
  .kpi span { font-size: 9px; text-transform: uppercase; letter-spacing: 0.07em; color: #64748b; }
  h2 { font-size: 11.5px; margin: 14px 0 5px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b;
       border-bottom: 1px solid #cbd5e1; padding: 3px 5px; }
  td { border-bottom: 1px solid #e2e8f0; padding: 4px 5px; vertical-align: top; }
  tr.over td { background: #fef2f2; }
  .num { font-family: Consolas, monospace; }
  footer { margin-top: 12px; border-top: 1px solid #e2e8f0; padding-top: 5px; font-size: 8.5px; color: #64748b; }
  .note { font-size: 8.5px; color: #64748b; margin-top: 6px; }
</style></head>
<body>
  <header>
    <div>
      <h1>Maintenance report — ${esc(report.label)}</h1>
      <div class="sub">${esc(report.from)} to ${esc(report.to)} · planned finish dates in this month</div>
    </div>
    <div class="right">Prepared by <b>${esc(technician)}</b><br />Factooooo · sample data</div>
  </header>

  <div class="kpis">
    <div class="kpi"><b>${report.total}</b><span>planned</span></div>
    <div class="kpi"><b>${report.completed}</b><span>completed</span></div>
    <div class="kpi"><b>${report.completionPct}%</b><span>completion</span></div>
    <div class="kpi"><b>${report.overdue}</b><span>overdue</span></div>
    <div class="kpi"><b>${report.onTime}</b><span>on time</span></div>
    <div class="kpi"><b>${report.avgSlipDays} d</b><span>average slip</span></div>
  </div>

  <h2>Planned versus actual, by machine</h2>
  <table>
    <thead><tr><th>Machine</th><th>Name</th><th>Planned</th><th>Completed</th><th>Overdue</th><th>Completion</th></tr></thead>
    <tbody>${machineRows || '<tr><td colspan="6">No machines in this month.</td></tr>'}</tbody>
  </table>

  <h2>Who is carrying the work, by technician</h2>
  <table>
    <thead><tr><th>Technician</th><th>Planned</th><th>Completed</th><th>On time</th><th>Overdue</th><th>Open</th><th>Completion</th></tr></thead>
    <tbody>${technicianRows || '<tr><td colspan="7">No work assigned in this month.</td></tr>'}</tbody>
  </table>

  <h2>Tasks</h2>
  <table>
    <thead><tr><th>Machine</th><th>Task</th><th>Technician</th><th>Planned finish</th><th>Actual finish</th><th>Progress</th><th>Status</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="7">No tasks were planned to finish in this month.</td></tr>'}</tbody>
  </table>

  <p class="note">On time means the actual finish was on or before the planned finish. Overdue means the planned
  finish has passed and the task is not completed. All figures come from the local database; the plant data in
  this build is simulated.</p>

  <footer>Factooooo · maintenance management · ${esc(report.label)}</footer>
</body></html>`
}

/* ------------------------------------------------------------------ Excel */

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0F172A' }
}

function styleHeaderRow(sheet: ExcelJS.Worksheet): void {
  const header = sheet.getRow(1)
  header.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }
  header.fill = HEADER_FILL
  header.height = 18
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
}

/** A real .xlsx workbook: summary, machine breakdown, and every task in the month. */
export async function buildWorkbook(report: MonthlyReport, technician: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Factooooo'
  wb.created = new Date()

  const summary = wb.addWorksheet('Summary')
  summary.columns = [
    { header: 'Measure', key: 'measure', width: 26 },
    { header: 'Value', key: 'value', width: 18 }
  ]
  summary.addRows([
    { measure: 'Month', value: report.label },
    { measure: 'Period', value: `${report.from} to ${report.to}` },
    { measure: 'Prepared by', value: technician },
    { measure: 'Planned tasks', value: report.total },
    { measure: 'Completed', value: report.completed },
    { measure: 'In progress', value: report.inProgress },
    { measure: 'Delayed', value: report.delayed },
    { measure: 'Not started', value: report.notStarted },
    { measure: 'Overdue', value: report.overdue },
    { measure: 'Completion %', value: report.completionPct },
    { measure: 'Completed on time', value: report.onTime },
    { measure: 'Completed late', value: report.late },
    { measure: 'Average slip (days)', value: report.avgSlipDays }
  ])
  styleHeaderRow(summary)

  const machines = wb.addWorksheet('By machine')
  machines.columns = [
    { header: 'Machine', key: 'code', width: 12 },
    { header: 'Name', key: 'name', width: 30 },
    { header: 'Planned', key: 'total', width: 10 },
    { header: 'Completed', key: 'completed', width: 12 },
    { header: 'Overdue', key: 'overdue', width: 10 },
    { header: 'Completion %', key: 'pct', width: 14 }
  ]
  machines.addRows(
    report.machines.map((m) => ({
      code: m.code,
      name: m.name,
      total: m.total,
      completed: m.completed,
      overdue: m.overdue,
      pct: m.completionPct
    }))
  )
  styleHeaderRow(machines)

  const people = wb.addWorksheet('By technician')
  people.columns = [
    { header: 'Technician', key: 'name', width: 22 },
    { header: 'Planned', key: 'total', width: 10 },
    { header: 'Completed', key: 'completed', width: 12 },
    { header: 'On time', key: 'onTime', width: 10 },
    { header: 'Overdue', key: 'overdue', width: 10 },
    { header: 'Still open', key: 'open', width: 12 },
    { header: 'Completion %', key: 'pct', width: 14 }
  ]
  people.addRows(
    report.technicians.map((t) => ({
      name: t.name,
      total: t.total,
      completed: t.completed,
      onTime: t.onTime,
      overdue: t.overdue,
      open: t.open,
      pct: t.completionPct
    }))
  )
  styleHeaderRow(people)
  people.autoFilter = { from: 'A1', to: 'G1' }

  const tasks = wb.addWorksheet('Tasks')
  tasks.columns = [
    { header: 'Machine', key: 'machine', width: 12 },
    { header: 'Task', key: 'title', width: 34 },
    { header: 'Category', key: 'category', width: 16 },
    { header: 'Technician', key: 'technician', width: 18 },
    { header: 'Priority', key: 'priority', width: 10 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Planned start', key: 'plannedStart', width: 15 },
    { header: 'Planned finish', key: 'plannedEnd', width: 15 },
    { header: 'Actual start', key: 'actualStart', width: 14 },
    { header: 'Actual finish', key: 'actualEnd', width: 14 },
    { header: 'Progress %', key: 'progress', width: 12 },
    { header: 'Overdue', key: 'overdue', width: 10 },
    { header: 'Delay reason', key: 'delay', width: 28 },
    { header: 'Remarks', key: 'remarks', width: 28 }
  ]
  tasks.addRows(
    report.tasks.map((t) => ({
      machine: t.machineCode,
      title: t.title,
      category: t.categoryName ?? '',
      technician: t.technicianName ?? '',
      priority: t.priority,
      status: t.status.replace('_', ' '),
      plannedStart: t.plannedStart,
      plannedEnd: t.plannedEnd,
      actualStart: t.actualStart ?? '',
      actualEnd: t.actualEnd ?? '',
      progress: t.progress,
      overdue: t.overdue ? 'yes' : 'no',
      delay: t.delayReason ?? '',
      remarks: t.remarks ?? ''
    }))
  )
  styleHeaderRow(tasks)
  tasks.autoFilter = { from: 'A1', to: 'N1' }

  const buffer = await wb.xlsx.writeBuffer()
  return Buffer.from(buffer)
}
