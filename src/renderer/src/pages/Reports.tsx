import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Loader2 } from 'lucide-react'
import type { MonthlyReport } from '@shared/types'
import { fmtDate } from '@/lib/format'

/**
 * Monthly report.
 *
 * The screen and the two exports are built from one MonthlyReport object, so the PDF, the spreadsheet
 * and the figures on screen cannot disagree. The percentages and averages are computed in the main
 * process where the data lives, not here.
 */
export default function Reports() {
  const now = new Date()
  const [year, setYear] = useState(now.getUTCFullYear())
  const [month, setMonth] = useState(now.getUTCMonth())
  const [report, setReport] = useState<MonthlyReport | null>(null)
  const [busy, setBusy] = useState<'pdf' | 'excel' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setReport(await window.factooooo.report.month(year, month))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [year, month])

  useEffect(() => {
    void load()
  }, [load])

  const shift = (delta: number) => {
    const next = new Date(Date.UTC(year, month + delta, 1))
    setYear(next.getUTCFullYear())
    setMonth(next.getUTCMonth())
  }

  const exportAs = async (kind: 'pdf' | 'excel') => {
    setBusy(kind)
    setMessage(null)
    try {
      const res = await window.factooooo.report.export(kind)
      if (res.ok) {
        setMessage(`${kind === 'excel' ? 'Spreadsheet' : 'PDF'} saved: ${res.path}`)
      } else if (!res.cancelled) {
        setError(res.error ?? 'Export failed')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div data-testid="reports-page" className="mx-auto max-w-[1180px] px-7 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[21px] font-semibold tracking-tight text-slate-900">Reports</h1>
            <span className="num rounded border border-amber-300 bg-amber-50 px-1.5 py-[2px] text-[9.5px] font-semibold tracking-wider text-amber-700">
              SAMPLE DATA
            </span>
          </div>
          <p className="mt-1 text-[12.5px] text-slate-600">
            Monthly maintenance progress, planned against actual, and status by machine.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              onClick={() => shift(-1)}
              data-testid="report-prev"
              aria-label="Previous month"
              className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
            >
              <ChevronLeft size={14} />
            </button>
            <span data-testid="report-month" className="num min-w-[132px] text-center text-[12.5px] font-semibold text-slate-800">
              {report?.label ?? '—'}
            </span>
            <button
              onClick={() => shift(1)}
              data-testid="report-next"
              aria-label="Next month"
              className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          <button
            onClick={() => void exportAs('pdf')}
            disabled={busy !== null}
            data-testid="export-pdf"
            className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {busy === 'pdf' ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />}
            Export PDF
          </button>
          <button
            onClick={() => void exportAs('excel')}
            disabled={busy !== null}
            data-testid="export-excel"
            className="flex items-center gap-1.5 rounded-md border border-emerald-600 bg-emerald-600 px-2.5 py-1.5 text-[12px] font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {busy === 'excel' ? <Loader2 size={12} className="animate-spin" /> : <FileSpreadsheet size={12} />}
            Export Excel
          </button>
        </div>
      </header>

      {(message || error) && (
        <div
          role={error ? 'alert' : 'status'}
          data-testid={error ? 'report-error' : 'report-message'}
          className={`mt-3 rounded-md px-3 py-2 text-[12px] ${
            error ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'
          }`}
        >
          {error ?? message}
        </div>
      )}

      {!report ? (
        <div className="mt-6 text-[12.5px] text-slate-500">Building the report…</div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {[
              { label: 'Planned', value: report.total, tone: 'text-slate-900' },
              { label: 'Completed', value: report.completed, tone: 'text-emerald-700' },
              { label: 'Completion', value: `${report.completionPct}%`, tone: 'text-emerald-700' },
              { label: 'Overdue', value: report.overdue, tone: report.overdue ? 'text-red-700' : 'text-slate-900' },
              { label: 'On time', value: report.onTime, tone: 'text-sky-700' },
              { label: 'Avg slip', value: `${report.avgSlipDays} d`, tone: 'text-orange-700' }
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-xl bg-white p-3.5 ring-1 ring-slate-200">
                <div className="text-[10px] font-semibold uppercase tracking-[0.11em] text-slate-500">{kpi.label}</div>
                <div className={`num mt-1 text-[22px] font-semibold leading-none ${kpi.tone}`}>{kpi.value}</div>
              </div>
            ))}
          </div>

          <section className="mt-4 rounded-xl bg-white ring-1 ring-slate-200">
            <h2 className="border-b border-slate-200 px-4 py-2.5 text-[13px] font-semibold text-slate-900">
              Planned versus actual, by machine
            </h2>
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-slate-50">
                  {['Machine', 'Name', 'Planned', 'Completed', 'Overdue', 'Completion'].map((h) => (
                    <th key={h} scope="col" className="px-4 py-2 text-[9.5px] font-semibold uppercase tracking-[0.11em] text-slate-500">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.machines.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-[12px] text-slate-500">
                      No maintenance was planned for this month.
                    </td>
                  </tr>
                ) : (
                  report.machines.map((m) => (
                    <tr key={m.code} data-testid="report-machine-row" className="border-t border-slate-100">
                      <td className="num px-4 py-2 text-[11.5px] font-semibold text-slate-800">{m.code}</td>
                      <td className="px-4 py-2 text-[12px] text-slate-700">{m.name}</td>
                      <td className="num px-4 py-2 text-[11.5px] text-slate-600">{m.total}</td>
                      <td className="num px-4 py-2 text-[11.5px] text-emerald-700">{m.completed}</td>
                      <td className={`num px-4 py-2 text-[11.5px] ${m.overdue ? 'text-red-700' : 'text-slate-500'}`}>
                        {m.overdue}
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200">
                            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(2, m.completionPct)}%` }} />
                          </div>
                          <span className="num text-[10.5px] text-slate-500">{m.completionPct}%</span>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          <section className="mt-4 rounded-xl bg-white ring-1 ring-slate-200" data-testid="report-technicians">
            <div className="flex items-baseline justify-between border-b border-slate-200 px-4 py-2.5">
              <h2 className="text-[13px] font-semibold text-slate-900">Who is carrying the work</h2>
              <span className="text-[10.5px] text-slate-500">Grouped by the person on the job now</span>
            </div>
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-slate-50">
                  {['Technician', 'Planned', 'Completed', 'On time', 'Overdue', 'Open', 'Completion'].map((h) => (
                    <th key={h} scope="col" className="px-4 py-2 text-[9.5px] font-semibold uppercase tracking-[0.11em] text-slate-500">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.technicians.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-[12px] text-slate-500">
                      No work was assigned in this month.
                    </td>
                  </tr>
                ) : (
                  report.technicians.map((t) => (
                    <tr key={t.name} data-testid="report-technician-row" className="border-t border-slate-100">
                      <td className="px-4 py-2 text-[12px] font-medium text-slate-800">{t.name}</td>
                      <td className="num px-4 py-2 text-[11.5px] text-slate-600">{t.total}</td>
                      <td className="num px-4 py-2 text-[11.5px] text-emerald-700">{t.completed}</td>
                      <td className="num px-4 py-2 text-[11.5px] text-slate-600">{t.onTime}</td>
                      <td className={`num px-4 py-2 text-[11.5px] ${t.overdue ? 'text-red-700' : 'text-slate-500'}`}>{t.overdue}</td>
                      <td className="num px-4 py-2 text-[11.5px] text-slate-600">{t.open}</td>
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200">
                            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(2, t.completionPct)}%` }} />
                          </div>
                          <span className="num text-[10.5px] text-slate-500">{t.completionPct}%</span>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          <section className="mt-4 rounded-xl bg-white ring-1 ring-slate-200">
            <div className="flex items-baseline justify-between border-b border-slate-200 px-4 py-2.5">
              <h2 className="text-[13px] font-semibold text-slate-900">Tasks planned to finish in {report.label}</h2>
              <span className="num text-[11px] text-slate-500">{report.tasks.length} tasks</span>
            </div>
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-slate-50">
                  {['Machine', 'Task', 'Technician', 'Planned finish', 'Actual finish', 'Progress', 'Status'].map((h) => (
                    <th key={h} scope="col" className="px-4 py-2 text-[9.5px] font-semibold uppercase tracking-[0.11em] text-slate-500">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.tasks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-[12px] text-slate-500">
                      Nothing was planned to finish in this month.
                    </td>
                  </tr>
                ) : (
                  report.tasks.map((t) => (
                    <tr key={t.id} data-testid="report-task-row" className="border-t border-slate-100">
                      <td className="num px-4 py-2 text-[11.5px] font-semibold text-slate-800">{t.machineCode}</td>
                      <td className="max-w-[280px] truncate px-4 py-2 text-[12px] text-slate-700">{t.title}</td>
                      <td className="px-4 py-2 text-[11.5px] text-slate-600">{t.technicianName ?? '—'}</td>
                      <td className="num px-4 py-2 text-[11px] text-slate-600">{fmtDate(t.plannedEnd)}</td>
                      <td className="num px-4 py-2 text-[11px] text-slate-500">{t.actualEnd ? fmtDate(t.actualEnd) : '—'}</td>
                      <td className="num px-4 py-2 text-[11px] text-slate-600">{t.progress}%</td>
                      <td className="px-4 py-2">
                        <span
                          className={`num rounded px-1.5 py-[2px] text-[9.5px] font-semibold uppercase tracking-wide ${
                            t.overdue
                              ? 'bg-red-600 text-white'
                              : t.status === 'completed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : t.status === 'in_progress'
                                  ? 'bg-orange-50 text-orange-700'
                                  : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {t.overdue ? 'overdue' : t.status.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          <p className="mt-2 text-[10.5px] text-slate-500">
            A task belongs to the month its planned finish falls in. On time means the actual finish was on or
            before the planned finish. Both exports come from these same figures.
          </p>
        </>
      )}
    </div>
  )
}
