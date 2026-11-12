import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Wrench
} from 'lucide-react'
import type {
  AssetRow,
  HistoryRow,
  MaintenanceSummary,
  ScheduleRow
} from '@shared/types'

type Tab = 'schedule' | 'assets' | 'history'
type Filter = 'all' | 'overdue' | 'week' | 'month'

/* ------------------------------------------------------------------ formatting helpers */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function fmtDate(iso: string | null): string {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

function fmtShort(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}

function relative(days: number): string {
  if (days === 0) return 'due today'
  if (days === 1) return 'due tomorrow'
  if (days === -1) return '1 day late'
  if (days < 0) return `${Math.abs(days)} days late`
  return `in ${days} days`
}

const fmtNum = (n: number): string => n.toLocaleString('en-GB')
const unitLabel = (unit: string | null): string => (unit === 'cycles' ? 'cyc' : 'h')

const PRIORITY_COLOR: Record<string, string> = {
  critical: 'bg-danger',
  high: 'bg-amber',
  medium: 'bg-info',
  low: 'bg-ink-mute/60'
}

/* ---------------------------------------------------------------------------- data hook */

function useMaintenance() {
  const [summary, setSummary] = useState<MaintenanceSummary | null>(null)
  const [schedule, setSchedule] = useState<ScheduleRow[]>([])
  const [assets, setAssets] = useState<AssetRow[]>([])
  const [history, setHistory] = useState<HistoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busyPlan, setBusyPlan] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [s, sc, a, h] = await Promise.all([
        window.factooooo.maintenance.summary(),
        window.factooooo.maintenance.schedule(),
        window.factooooo.maintenance.assets(),
        window.factooooo.maintenance.history(60)
      ])
      setSummary(s)
      setSchedule(sc)
      setAssets(a)
      setHistory(h)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const complete = useCallback(
    async (planId: number) => {
      setBusyPlan(planId)
      try {
        const res = await window.factooooo.maintenance.complete(planId)
        if (!res.ok) setError(res.error ?? 'Could not complete this job')
        await load()
        return res
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
        return null
      } finally {
        setBusyPlan(null)
      }
    },
    [load]
  )

  const reset = useCallback(async () => {
    setLoading(true)
    await window.factooooo.maintenance.resetDemo()
    await load()
  }, [load])

  return { summary, schedule, assets, history, loading, busyPlan, error, complete, reset, reload: load }
}

/* ------------------------------------------------------------------------- small pieces */

function Kpi({
  label,
  value,
  unit,
  sub,
  tone = 'neutral',
  icon: Icon
}: {
  label: string
  value: string | number
  unit?: string
  sub: string
  tone?: 'neutral' | 'danger' | 'amber' | 'teal'
  icon: React.ComponentType<{ size?: number; className?: string }>
}) {
  const toneRing =
    tone === 'danger'
      ? 'border-danger/25'
      : tone === 'amber'
        ? 'border-amber/25'
        : tone === 'teal'
          ? 'border-teal/25'
          : 'border-line'
  const toneText =
    tone === 'danger' ? 'text-danger' : tone === 'amber' ? 'text-amber' : tone === 'teal' ? 'text-teal' : 'text-ink'

  return (
    <div className={`panel ${toneRing} px-4 py-3.5`}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-[10.5px] font-medium uppercase leading-tight tracking-[0.11em] text-ink-mute">{label}</div>
        <Icon size={13} className="mt-[1px] shrink-0 opacity-50" />
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className={`num text-[26px] font-semibold leading-none ${toneText}`}>{value}</span>
        {unit && <span className="num text-[11px] text-ink-mute">{unit}</span>}
      </div>
      <div className="mt-2 text-[10.5px] leading-snug text-ink-mute">{sub}</div>
    </div>
  )
}

function StateChip({ row }: { row: ScheduleRow }) {
  // Usage-based plans are counted in meter units, calendar plans in days.
  const label =
    row.trigger === 'meter' && row.meterRemaining !== null
      ? row.meterRemaining <= 0
        ? `${fmtNum(Math.abs(Math.round(row.meterRemaining)))} ${unitLabel(row.meterUnit)} OVER`
        : `${fmtNum(Math.round(row.meterRemaining))} ${unitLabel(row.meterUnit)} LEFT`
      : relative(row.daysUntil).toUpperCase()

  if (row.state === 'overdue') {
    return (
      <span className="num rounded border border-danger/30 bg-danger/10 px-1.5 py-[2px] text-[9.5px] font-semibold tracking-wide text-danger">
        {label}
      </span>
    )
  }
  if (row.state === 'due-soon') {
    return (
      <span className="num rounded border border-amber/30 bg-amber/10 px-1.5 py-[2px] text-[9.5px] font-semibold tracking-wide text-amber">
        {label}
      </span>
    )
  }
  return (
    <span className="num rounded border border-line bg-white/[0.02] px-1.5 py-[2px] text-[9.5px] font-medium tracking-wide text-ink-mute">
      {label}
    </span>
  )
}

function SchedRowView({
  row,
  busy,
  onComplete
}: {
  row: ScheduleRow
  busy: boolean
  onComplete: (id: number) => void
}) {
  const bar = row.state === 'overdue' ? 'bg-danger' : row.state === 'due-soon' ? 'bg-amber' : 'bg-line-strong'

  return (
    <div
      data-plan-id={row.planId}
      data-state={row.state}
      data-trigger={row.trigger}
      data-asset={row.assetTag}
      className="group relative grid grid-cols-[3px_86px_1fr_auto] items-center gap-3 border-b border-line/60 px-3 py-2.5 transition-colors last:border-b-0 hover:bg-white/[0.018]"
    >
      <span className={`h-9 w-[3px] rounded-full ${bar}`} />

      {row.trigger === 'meter' ? (
        <div className="min-w-0">
          <div className="num text-[11px] leading-tight text-ink">{fmtNum(Math.round(row.meterCurrent ?? 0))}</div>
          <div className="num mt-[1px] text-[9px] uppercase tracking-wide text-ink-mute">
            {unitLabel(row.meterUnit)} run
          </div>
          <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-line">
            <div
              className={`h-full rounded-full ${
                row.state === 'overdue' ? 'bg-danger' : row.state === 'due-soon' ? 'bg-amber' : 'bg-teal/70'
              }`}
              style={{ width: `${Math.max(3, Math.round((row.meterPct ?? 0) * 100))}%` }}
            />
          </div>
        </div>
      ) : (
        <div className="min-w-0">
          <div className="num text-[12px] font-medium text-ink">{fmtShort(row.nextDue)}</div>
          <div className="mt-[2px] flex items-center gap-1">
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${PRIORITY_COLOR[row.priority] ?? 'bg-ink-mute'}`} />
            <span className="num truncate text-[9.5px] uppercase tracking-wide text-ink-mute">{row.priority}</span>
          </div>
        </div>
      )}

      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <span className={`h-1.5 w-1.5 shrink-0 translate-y-[-1px] rounded-full ${PRIORITY_COLOR[row.priority] ?? 'bg-ink-mute'}`} />
          <span className="num shrink-0 text-[10.5px] font-semibold tracking-wide text-teal/90">{row.assetTag}</span>
          <span className="truncate text-[11px] text-ink-mute">{row.assetName}</span>
        </div>
        <div className="mt-[3px] flex items-center gap-2">
          <span className="truncate text-[12.5px] text-ink">{row.title}</span>
          <StateChip row={row} />
        </div>
        <div className="num mt-[3px] truncate text-[10px] text-ink-mute/80">
          {row.taskCode} ·{' '}
          {row.trigger === 'meter'
            ? `every ${fmtNum(row.meterInterval ?? 0)} ${unitLabel(row.meterUnit)}`
            : `every ${row.intervalDays} d`}{' '}
          · {row.estHours} h · {row.assignedTo}
          {row.notes ? ` · ${row.notes}` : ''}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          onClick={() => onComplete(row.planId)}
          disabled={busy}
          className="flex items-center gap-1.5 rounded border border-teal/30 bg-teal/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-teal transition-colors hover:border-teal/50 hover:bg-teal/15 disabled:opacity-50"
          title="Record this job as completed today"
        >
          {busy ? <Loader2 size={11} className="animate-spin" /> : <CheckCircle2 size={11} />}
          Complete
        </button>
      </div>
    </div>
  )
}

function SectionHeader({ title, count, tone }: { title: string; count: number; tone?: 'danger' | 'amber' }) {
  const color = tone === 'danger' ? 'text-danger' : tone === 'amber' ? 'text-amber' : 'text-ink-mute'
  return (
    <div className="flex items-center gap-2 border-b border-line/70 bg-void/30 px-3 py-2">
      <span className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${color}`}>{title}</span>
      <span className="num rounded bg-white/[0.04] px-1.5 text-[9.5px] text-ink-mute">{count}</span>
    </div>
  )
}

/* ------------------------------------------------------------------------------- page */

export default function Maintenance() {
  const { summary, schedule, assets, history, loading, busyPlan, error, complete, reset } = useMaintenance()
  const [tab, setTab] = useState<Tab>('schedule')
  const [filter, setFilter] = useState<Filter>('all')
  const [toast, setToast] = useState<string | null>(null)
  const [systemInfo, setSystemInfo] = useState<string>('')

  useEffect(() => {
    void window.factooooo.system.info().then((i) => {
      const s = i.storage.sqlite
      setSystemInfo(`SQLite ${s.version ?? '?'} · ${i.runtime.electron} · ${i.storage.dataDir}`)
    })
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4200)
    return () => clearTimeout(t)
  }, [toast])

  const onComplete = async (planId: number) => {
    const res = await complete(planId)
    if (res?.ok) setToast(`Job recorded · next due ${fmtDate(res.nextDue)}${res.onTime ? '' : ' · completed late'}`)
  }

  const filtered = useMemo(() => {
    if (filter === 'overdue') return schedule.filter((r) => r.state === 'overdue')
    if (filter === 'week') return schedule.filter((r) => r.daysUntil <= 7)
    if (filter === 'month') return schedule.filter((r) => r.daysUntil <= 30)
    return schedule
  }, [schedule, filter])

  const groups = useMemo(
    () => ({
      overdue: filtered.filter((r) => r.state === 'overdue'),
      week: filtered.filter((r) => r.state === 'due-soon'),
      upcoming: filtered.filter((r) => r.state === 'scheduled')
    }),
    [filtered]
  )

  const TABS: { id: Tab; label: string; count?: number }[] = [
    { id: 'schedule', label: 'Schedule', count: schedule.length },
    { id: 'assets', label: 'Assets', count: assets.length },
    { id: 'history', label: 'History', count: history.length }
  ]

  const FILTERS: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'week', label: 'Next 7 days' },
    { id: 'month', label: 'Next 30 days' }
  ]

  return (
    <div className="mx-auto max-w-[1240px] px-7 py-6">
      {/* header */}
      <div className="flex items-start justify-between gap-6">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[21px] font-semibold tracking-tight text-ink">Planned Maintenance</h1>
            <span className="num rounded border border-teal/25 bg-teal/[0.07] px-1.5 py-[2px] text-[9.5px] font-semibold tracking-wider text-teal">
              SIMULATED DATA
            </span>
          </div>
          <p className="mt-1 max-w-[700px] text-[12.5px] leading-relaxed text-ink-dim">
            Every asset, maintenance plan and due date below is a real database row. Completing a job writes
            history and rolls the schedule forward by one interval.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="eyebrow">Today</div>
          <div className="num mt-1 text-[12px] text-ink-dim">{summary ? fmtDate(summary.today) : '—'}</div>
        </div>
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded border border-danger/30 bg-danger/[0.08] px-3 py-2.5">
          <AlertTriangle size={13} className="mt-[1px] shrink-0 text-danger" />
          <span className="text-[11.5px] text-danger/90">{error}</span>
        </div>
      )}

      {toast && (
        <div className="mt-4 flex items-center gap-2 rounded border border-ok/30 bg-ok/[0.08] px-3 py-2.5">
          <CheckCircle2 size={13} className="shrink-0 text-ok" />
          <span className="text-[11.5px] text-ok/95">{toast}</span>
        </div>
      )}

      {/* KPIs */}
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Overdue"
          value={summary?.overdue ?? '—'}
          unit="jobs"
          sub={summary ? `${summary.overdueHours} h of work past due` : 'loading'}
          tone={summary && summary.overdue > 0 ? 'danger' : 'neutral'}
          icon={AlertTriangle}
        />
        <Kpi
          label="Due next 7 days"
          value={summary?.due7 ?? '—'}
          unit="jobs"
          sub={summary ? `${summary.plannedHours7} h planned · ${summary.dueToday} due today` : 'loading'}
          tone={summary && summary.due7 > 0 ? 'amber' : 'neutral'}
          icon={CalendarClock}
        />
        <Kpi
          label="On-time compliance · 90 d"
          value={summary ? summary.compliance90 : '—'}
          unit="%"
          sub={summary ? `${summary.scheduledSampled} scheduled jobs in window` : 'loading'}
          tone="teal"
          icon={ShieldCheck}
        />
        <Kpi
          label="Plan coverage"
          value={summary ? `${summary.assetsCovered}/${summary.assets}` : '—'}
          unit="assets"
          sub={summary ? `${summary.totalPlans} active maintenance plans` : 'loading'}
          icon={ClipboardList}
        />
      </div>

      {/* tabs */}
      <div className="mt-6 flex items-center justify-between border-b border-line">
        <div className="flex items-center gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={[
                'relative -mb-px flex items-center gap-1.5 px-3 py-2.5 text-[12.5px] transition-colors',
                tab === t.id ? 'text-ink' : 'text-ink-mute hover:text-ink-dim'
              ].join(' ')}
            >
              {t.label}
              {typeof t.count === 'number' && (
                <span className="num rounded bg-white/[0.05] px-1.5 text-[9.5px] text-ink-mute">{t.count}</span>
              )}
              {tab === t.id && <span className="absolute inset-x-0 -bottom-px h-[2px] rounded-t bg-teal" />}
            </button>
          ))}
        </div>

        {tab === 'schedule' && (
          <div className="flex items-center gap-1 pb-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={[
                  'rounded border px-2 py-1 text-[10.5px] transition-colors',
                  filter === f.id
                    ? 'border-line-strong bg-elevated text-ink'
                    : 'border-transparent text-ink-mute hover:text-ink-dim'
                ].join(' ')}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-10 text-[12px] text-ink-mute">
          <Loader2 size={13} className="animate-spin" /> Loading maintenance data…
        </div>
      ) : tab === 'schedule' ? (
        <div className="panel mt-4 overflow-hidden">
          {filtered.length === 0 && (
            <div className="flex flex-col items-center gap-2 py-14 text-ink-mute">
              <CheckCircle2 size={20} className="text-ok/70" />
              <span className="text-[12.5px]">Nothing in this window. The schedule is clear.</span>
            </div>
          )}

          {groups.overdue.length > 0 && (
            <>
              <SectionHeader title="Overdue" count={groups.overdue.length} tone="danger" />
              {groups.overdue.map((r) => (
                <SchedRowView key={r.planId} row={r} busy={busyPlan === r.planId} onComplete={onComplete} />
              ))}
            </>
          )}

          {groups.week.length > 0 && (
            <>
              <SectionHeader title="Due this week" count={groups.week.length} tone="amber" />
              {groups.week.map((r) => (
                <SchedRowView key={r.planId} row={r} busy={busyPlan === r.planId} onComplete={onComplete} />
              ))}
            </>
          )}

          {groups.upcoming.length > 0 && (
            <>
              <SectionHeader title="Upcoming" count={groups.upcoming.length} />
              {groups.upcoming.map((r) => (
                <SchedRowView key={r.planId} row={r} busy={busyPlan === r.planId} onComplete={onComplete} />
              ))}
            </>
          )}
        </div>
      ) : tab === 'assets' ? (
        <div className="panel mt-4 overflow-hidden">
          <div className="grid grid-cols-[90px_1fr_150px_90px_70px_120px_110px] gap-3 border-b border-line/70 bg-void/30 px-4 py-2">
            {['Asset', 'Description', 'Line', 'Criticality', 'Plans', 'Next due', 'Status'].map((h) => (
              <span key={h} className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-ink-mute">
                {h}
              </span>
            ))}
          </div>
          {assets.map((a) => {
            const tone =
              a.state === 'overdue'
                ? 'text-danger'
                : a.state === 'due-soon'
                  ? 'text-amber'
                  : a.state === 'ok'
                    ? 'text-teal'
                    : 'text-ink-mute'
            return (
              <div
                key={a.id}
                className="grid grid-cols-[90px_1fr_150px_90px_70px_120px_110px] items-center gap-3 border-b border-line/50 px-4 py-2.5 last:border-b-0 hover:bg-white/[0.018]"
              >
                <span className="num text-[11.5px] font-semibold tracking-wide text-teal/90">{a.tag}</span>
                <div className="min-w-0">
                  <div className="truncate text-[12px] text-ink">{a.name}</div>
                  <div className="num mt-[1px] truncate text-[9.5px] text-ink-mute">
                    {fmtNum(a.runtimeHours)} h{a.cycleCount > 0 ? ` · ${fmtNum(a.cycleCount)} cyc` : ''}
                  </div>
                </div>
                <span className="truncate text-[11px] text-ink-dim">{a.line}</span>
                <span className="flex items-center gap-1.5 text-[11px] text-ink-dim">
                  <span className={`h-1.5 w-1.5 rounded-full ${PRIORITY_COLOR[a.criticality] ?? 'bg-ink-mute'}`} />
                  {a.criticality}
                </span>
                <span className="num text-[11px] text-ink-dim">{a.planCount}</span>
                <span className="num text-[11px] text-ink-dim">{fmtDate(a.nextDue)}</span>
                <span className={`num text-[10.5px] uppercase tracking-wide ${tone}`}>
                  {a.state === 'due-soon' ? 'due soon' : a.state}
                </span>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="panel mt-4 overflow-hidden">
          <div className="grid grid-cols-[110px_90px_1fr_130px_70px_90px] gap-3 border-b border-line/70 bg-void/30 px-4 py-2">
            {['Completed', 'Asset', 'Task', 'Technician', 'Hours', 'Result'].map((h) => (
              <span key={h} className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-ink-mute">
                {h}
              </span>
            ))}
          </div>
          {history.map((h) => (
            <div
              key={h.id}
              className="grid grid-cols-[110px_90px_1fr_130px_70px_90px] items-center gap-3 border-b border-line/50 px-4 py-2.5 last:border-b-0 hover:bg-white/[0.018]"
            >
              <span className="num text-[11px] text-ink-dim">{fmtDate(h.completedAt)}</span>
              <span className="num text-[11px] font-semibold tracking-wide text-teal/90">{h.assetTag}</span>
              <span className="truncate text-[12px] text-ink">
                {h.title} <span className="num text-[10px] text-ink-mute">{h.taskCode}</span>
              </span>
              <span className="truncate text-[11px] text-ink-dim">{h.completedBy}</span>
              <span className="num text-[11px] text-ink-dim">{h.hours}</span>
              <span
                className={`num rounded px-1.5 py-[2px] text-[9.5px] font-semibold uppercase tracking-wide ${
                  h.onTime ? 'bg-ok/10 text-ok' : 'bg-amber/10 text-amber'
                }`}
              >
                {h.onTime ? 'on time' : 'late'}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* footer */}
      <div className="mt-4 flex flex-wrap items-center gap-3 pb-2 text-[10.5px] text-ink-mute/70">
        <span className="flex items-center gap-1.5">
          <Wrench size={10} />
          Planned maintenance workspace · focused build
        </span>
        <span className="h-3 w-px bg-line" />
        <span className="num truncate">{systemInfo}</span>
        <button
          onClick={reset}
          className="ml-auto flex items-center gap-1.5 rounded border border-line px-2 py-1 text-[10px] text-ink-mute transition-colors hover:border-line-strong hover:text-ink-dim"
          title="Restore the demonstration dataset to its original state"
        >
          <RotateCcw size={10} />
          Reset demo data
        </button>
      </div>
    </div>
  )
}
