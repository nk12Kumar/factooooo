import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { migrate } from './schema'
import { seedDemoData } from './seed'
import { listTasks } from './tasks'
import { monthlyReport } from './report'
import { buildWorkbook, buildReportHtml } from '../reports/report-export'
import type { Db } from './driver'

/**
 * The monthly report and its two exports.
 *
 * The point of these tests is that the exports are real files that open: the workbook is read back
 * with the same library an accountant's Excel would use, and the figures in it are compared with the
 * query that produced them.
 */

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void
    prepare(sql: string): { get(...p: unknown[]): unknown; all(...p: unknown[]): unknown[]; run(...p: unknown[]): unknown }
    close(): void
  }
}

function freshDb(): Db {
  const raw = new DatabaseSync(':memory:')
  const db: Db = {
    exec: (sql) => raw.exec(sql),
    prepare: (sql) => raw.prepare(sql) as never,
    close: () => raw.close()
  }
  migrate(db)
  seedDemoData(db)
  return db
}

/** A month that definitely contains seeded work. */
function aMonthWithWork(db: Db): { year: number; month: number } {
  const task = listTasks(db).sort((a, b) => a.plannedEnd.localeCompare(b.plannedEnd))[0]
  const [year, month] = task.plannedEnd.split('-').map(Number)
  return { year, month: month - 1 }
}

describe('monthly report', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('counts only the tasks planned to finish inside the month', () => {
    const { year, month } = aMonthWithWork(db)
    const report = monthlyReport(db, year, month)
    const all = listTasks(db)
    for (const task of report.tasks) {
      expect(task.plannedEnd >= report.from).toBe(true)
      expect(task.plannedEnd <= report.to).toBe(true)
    }
    expect(report.tasks.length).toBeLessThanOrEqual(all.length)
    expect(report.total).toBe(report.tasks.length)
  })

  it('adds up: every task is in exactly one status', () => {
    const { year, month } = aMonthWithWork(db)
    const r = monthlyReport(db, year, month)
    expect(r.completed + r.inProgress + r.delayed + r.notStarted).toBe(r.total)
  })

  it('completes the on-time and late split', () => {
    const { year, month } = aMonthWithWork(db)
    const r = monthlyReport(db, year, month)
    expect(r.onTime + r.late).toBe(r.completed)
    for (const task of r.tasks.filter((t) => t.status === 'completed')) {
      if (task.actualEnd && task.actualEnd <= task.plannedEnd) {
        expect(r.onTime).toBeGreaterThan(0)
      }
    }
  })

  it('machine lines sum to the monthly total', () => {
    const { year, month } = aMonthWithWork(db)
    const r = monthlyReport(db, year, month)
    const sum = r.machines.reduce((s, m) => s + m.total, 0)
    expect(sum).toBe(r.total)
    for (const m of r.machines) {
      expect(m.completionPct).toBe(Math.round((m.completed / m.total) * 1000) / 10)
    }
  })

  it('returns an empty but valid report for a month with nothing in it', () => {
    const r = monthlyReport(db, 2019, 0)
    expect(r.total).toBe(0)
    expect(r.completionPct).toBe(0)
    expect(r.avgSlipDays).toBe(0)
    expect(r.machines).toEqual([])
  })
})

describe('exports', () => {
  let db: Db

  beforeEach(() => {
    db = freshDb()
  })

  it('writes a workbook that can be read back, with the same figures', async () => {
    const { year, month } = aMonthWithWork(db)
    const report = monthlyReport(db, year, month)
    const buffer = await buildWorkbook(report, 'Anita Sharma')

    // A real zip, so Excel will open it.
    expect(buffer.subarray(0, 2).toString()).toBe('PK')
    expect(buffer.length).toBeGreaterThan(4000)

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buffer as never)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Summary', 'By machine', 'By technician', 'Tasks'])

    // The workbook must agree with the screen: every person's jobs, and the same total.
    const people = wb.getWorksheet('By technician')!
    let planned = 0
    const names: string[] = []
    people.eachRow((row, index) => {
      if (index === 1) return // header
      names.push(String(row.getCell(1).value ?? ''))
      planned += Number(row.getCell(2).value ?? 0)
    })
    expect(planned).toBe(report.total)
    for (const line of report.technicians) {
      expect(names).toContain(line.name)
    }

    const summary = wb.getWorksheet('Summary')!
    const rows = summary.getSheetValues() as unknown[][]
    const flat = rows.filter(Boolean).map((r) => (r as unknown[]).slice(1))
    const find = (label: string) => flat.find((r) => r[0] === label)?.[1]
    expect(find('Month')).toBe(report.label)
    expect(find('Planned tasks')).toBe(report.total)
    expect(find('Completed')).toBe(report.completed)
    expect(find('Prepared by')).toBe('Anita Sharma')

    const tasks = wb.getWorksheet('Tasks')!
    expect(tasks.actualRowCount).toBe(report.tasks.length + 1) // plus the header
  })

  it('produces a printable HTML report with the month and the totals', () => {
    const { year, month } = aMonthWithWork(db)
    const report = monthlyReport(db, year, month)
    const html = buildReportHtml(report, 'Anita Sharma')
    expect(html).toContain(report.label)
    expect(html).toContain('Anita Sharma')
    expect(html).toContain(`${report.completionPct}%`)
    expect(html).toContain('Planned versus actual')
  })

  it('escapes task text in the printable report', () => {
    const { year, month } = aMonthWithWork(db)
    const report = monthlyReport(db, year, month)
    if (report.tasks.length > 0) report.tasks[0] = { ...report.tasks[0], title: '<b>bold</b> & "quoted"' }
    const html = buildReportHtml(report, 'x')
    expect(html).not.toContain('<b>bold</b> & "quoted"')
    expect(html).toContain('&lt;b&gt;')
  })
})
