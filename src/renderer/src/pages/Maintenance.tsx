import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CalendarClock, CheckCircle2, ClipboardList, Loader2, RotateCcw, ShieldCheck, Wrench } from 'lucide-react'
import type { AskAnswer } from '@shared/types'
import { fmtDate } from '@/lib/format'
import { useMaintenance } from '@/hooks/useMaintenance'
import { useUi } from '@/store/ui'
import Kpi from '@/components/maintenance/Kpi'
import TodayList from '@/components/maintenance/TodayList'
import ScheduleList from '@/components/maintenance/ScheduleList'
import AssetsTable from '@/components/maintenance/AssetsTable'
import HistoryTable from '@/components/maintenance/HistoryTable'

type Tab = 'today' | 'schedule' | 'assets' | 'history'
type Filter = 'all' | 'overdue' | 'week' | 'month'

const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'assets', label: 'Assets' },
  { id: 'history', label: 'History' }
]

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'week', label: 'Next 7 days' },
  { id: 'month', label: 'Next 30 days' }
]

export default function Maintenance() {
  const {
    summary,
    schedule,
    assets,
    history,
    today,
    horizon,
    setHorizon,
    loading,
    busyPlan,
    error,
    complete,
    defer,
    skip,
    recordMeter,
    reset
  } = useMaintenance()
  const [tab, setTab] = useState<Tab>('today')
  const [filter, setFilter] = useState<Filter>('all')
  const [toast, setToast] = useState<string | null>(null)
  const [systemInfo, setSystemInfo] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)

  // A result chosen in the palette becomes a place: switch to the right tab, mark the row, and let
  // the palette close behind it.
  const focus = useUi((s) => s.focus)
  const clearFocus = useUi((s) => s.clearFocus)
  const openPalette = useUi((s) => s.openPalette)
  const [highlight, setHighlight] = useState<{ kind: 'asset' | 'plan'; id: number } | null>(null)

  useEffect(() => {
    if (!focus) return
    setHighlight({ kind: focus.kind, id: focus.id })
    setTab(focus.kind === 'asset' ? 'assets' : 'today')
    const t = setTimeout(() => {
      setHighlight(null)
      clearFocus()
    }, 4000)
    return () => clearTimeout(t)
  }, [focus, clearFocus])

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
    if (res?.ok) {
      setToast(`Job recorded · next due ${fmtDate(res.nextDue)}${res.onTime ? '' : ' · completed late'}`)
    } else if (res?.error && !/Already recorded/.test(res.error)) {
      setToast(null)
    }
  }

  const onDefer = async (planId: number, days: number, reason: string) => {
    const ok = await defer(planId, days, reason)
    if (ok) setToast(`Deferred by ${days} day${days === 1 ? '' : 's'} · reason recorded`)
    return ok
  }

  const onSkip = async (planId: number, reason: string) => {
    const ok = await skip(planId, reason)
    if (ok) setToast('Skip recorded · the job stays on the overdue list')
    return ok
  }

  const onMeter = async (assetId: number, hours: number | null, cycles: number | null) => {
    const ok = await recordMeter(assetId, hours, cycles)
    if (ok) setToast('Reading saved · usage-based plans recalculated')
    return ok
  }

  const filtered = useMemo(() => {
    if (filter === 'overdue') return schedule.filter((r) => r.state === 'overdue')
    if (filter === 'week') return schedule.filter((r) => r.daysUntil <= 7)
    if (filter === 'month') return schedule.filter((r) => r.daysUntil <= 30)
    return schedule
  }, [schedule, filter])

  const counts = { today: today.length, schedule: schedule.length, assets: assets.length, history: history.length }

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
            Today is the shift worklist: what to do now, in order. Every asset, plan and due date below is a
            real database row — completing, deferring or skipping a job writes an event, so the record always
            says what happened, who did it and why.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="eyebrow">Today</div>
          <div className="num mt-1 text-[12px] text-ink-dim">{summary ? fmtDate(summary.today) : '—'}</div>
        </div>
      </div>

      {/* live regions: errors and confirmations announced, not just drawn */}
      <div aria-live="polite" role="status">
        {toast && (
          <div
            data-testid="toast"
            className="mt-4 flex items-center gap-2 rounded border border-ok/30 bg-ok/[0.08] px-3 py-2.5"
          >
            <CheckCircle2 size={13} className="shrink-0 text-ok" aria-hidden="true" />
            <span className="text-[11.5px] text-ok/95">{toast}</span>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded border border-danger/30 bg-danger/[0.08] px-3 py-2.5"
        >
          <AlertTriangle size={13} className="mt-[1px] shrink-0 text-danger" aria-hidden="true" />
          <span className="text-[11.5px] text-danger/90">{error}</span>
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
          onExplain={() => openPalette(null, 'which jobs are overdue')}
        />
        <Kpi
          label="Due next 7 days"
          value={summary?.due7 ?? '—'}
          unit="jobs"
          sub={summary ? `${summary.plannedHours7} h planned · ${summary.dueToday} due today` : 'loading'}
          tone={summary && summary.due7 > 0 ? 'amber' : 'neutral'}
          icon={CalendarClock}
          onExplain={() => openPalette(null, 'what is due in the next 7 days')}
        />
        <Kpi
          label="On-time compliance · 90 d"
          value={summary ? summary.compliance90 : '—'}
          unit="%"
          sub={summary ? `${summary.scheduledSampled} scheduled jobs in window` : 'loading'}
          tone="teal"
          icon={ShieldCheck}
          onExplain={() => openPalette(null, 'on-time compliance in the last 90 days')}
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
        <div className="flex items-center gap-1" role="tablist" aria-label="Maintenance views">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => setTab(t.id)}
              className={[
                'relative -mb-px flex items-center gap-1.5 px-3 py-2.5 text-[12.5px] transition-colors',
                tab === t.id ? 'text-ink' : 'text-ink-mute hover:text-ink-dim'
              ].join(' ')}
            >
              {t.label}
              <span className="num rounded bg-white/[0.05] px-1.5 text-[9.5px] text-ink-mute">{counts[t.id]}</span>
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
                aria-pressed={filter === f.id}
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
        <div className="flex items-center gap-2 py-10 text-[12px] text-ink-mute" role="status">
          <Loader2 size={13} className="animate-spin" aria-hidden="true" /> Loading maintenance data…
        </div>
      ) : (
        <div id={`panel-${tab}`} role="tabpanel">
          {tab === 'today' && (
            <TodayList
              rows={today}
              horizon={horizon}
              onHorizonChange={(d) => void setHorizon(d)}
              busyPlan={busyPlan}
              onComplete={onComplete}
              onDefer={onDefer}
              onSkip={onSkip}
              highlightPlan={highlight?.kind === 'plan' ? highlight.id : null}
            />
          )}
          {tab === 'schedule' && <ScheduleList rows={filtered} busyPlan={busyPlan} onComplete={onComplete} />}
          {tab === 'assets' && (
            <AssetsTable
              assets={assets}
              onRecordMeter={onMeter}
              focusId={highlight?.kind === 'asset' ? highlight.id : null}
            />
          )}
          {tab === 'history' && <HistoryTable history={history} />}
        </div>
      )}

      {/* footer */}
      <div className="mt-4 flex flex-wrap items-center gap-3 pb-2 text-[10.5px] text-ink-mute/70">
        <span className="flex items-center gap-1.5">
          <Wrench size={10} aria-hidden="true" />
          Planned maintenance workspace · focused build
        </span>
        <span className="h-3 w-px bg-line" aria-hidden="true" />
        <span className="num truncate">{systemInfo}</span>
        <button
          onClick={() => setConfirmReset(true)}
          data-testid="reset-demo"
          className="ml-auto flex items-center gap-1.5 rounded border border-line px-2 py-1 text-[10px] text-ink-mute transition-colors hover:border-line-strong hover:text-ink-dim"
          title="Restore the demonstration dataset to its original state"
        >
          <RotateCcw size={10} aria-hidden="true" />
          Reset demo data
        </button>
      </div>
      {/* Destructive action: a single click used to erase history with no way back. */}
      {confirmReset && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-void/70 px-4 backdrop-blur-sm">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="reset-title"
            data-testid="reset-dialog"
            className="w-full max-w-[420px] rounded-xl border border-line-strong bg-panel p-5 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]"
          >
            <h2 id="reset-title" className="text-[14px] font-semibold text-ink">
              Reset the demonstration data?
            </h2>
            <p className="mt-2 text-[12px] leading-relaxed text-ink-dim">
              This deletes every completion, deferral, skip and meter reading in this database and puts the
              demonstration plant back as it was. There is no undo, and no backup is taken.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setConfirmReset(false)}
                className="rounded border border-line px-3 py-1.5 text-[11.5px] text-ink-mute hover:text-ink-dim"
              >
                Keep my data
              </button>
              <button
                onClick={() => {
                  setConfirmReset(false)
                  void reset()
                }}
                data-testid="reset-confirm"
                className="rounded border border-danger/40 bg-danger/[0.1] px-3 py-1.5 text-[11.5px] font-medium text-danger hover:bg-danger/15"
              >
                Reset everything
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
