import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Camera, Loader2, Pencil, Plus, Printer, Search, Trash2, X } from 'lucide-react'
import type { Category, CurrentUser, Machine, PartRow, TaskInput, TaskRow, Technician } from '@shared/types'
import { fmtDate } from '@/lib/format'

const toInput = (task: TaskRow): TaskInput => ({
  id: task.id,
  machineId: task.machineId,
  categoryId: task.categoryId,
  technicianId: task.technicianId,
  title: task.title,
  description: task.description,
  plannedStart: task.plannedStart,
  plannedEnd: task.plannedEnd,
  actualStart: task.actualStart,
  actualEnd: task.actualEnd,
  priority: task.priority,
  status: task.status,
  progress: task.progress,
  remarks: task.remarks,
  delayReason: task.delayReason,
  photoPath: task.photoPath,
  recurrence: task.recurrence,
  recurrenceDays: task.recurrenceDays,
  parts: task.parts.map((p) => ({ partId: p.partId, qty: p.qty }))
})



/**
 * Task management: the table, and the form behind it.
 *
 * Every change writes to the database immediately and the list is re-read from it — no optimistic
 * guessing, so the screen can never show a job that the database does not have.
 */

const STATUS_LABEL: Record<TaskRow['status'], string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
  delayed: 'Delayed'
}

const STATUS_CHIP: Record<TaskRow['status'], string> = {
  not_started: 'bg-slate-100 text-slate-600 ring-slate-200',
  in_progress: 'bg-orange-50 text-orange-700 ring-orange-200',
  completed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  delayed: 'bg-red-50 text-red-700 ring-red-200'
}

const PRIORITY_CHIP: Record<TaskRow['priority'], string> = {
  low: 'text-slate-500',
  medium: 'text-sky-700',
  high: 'text-red-700'
}

const today = () => new Date().toISOString().slice(0, 10)

const emptyTask = (): TaskInput => ({
  machineId: 0,
  categoryId: null,
  technicianId: null,
  title: '',
  description: '',
  plannedStart: today(),
  plannedEnd: today(),
  actualStart: null,
  actualEnd: null,
  priority: 'medium',
  status: 'not_started',
  progress: 0,
  recurrence: 'none' as const,
  recurrenceDays: null,
  remarks: '',
  delayReason: ''
})

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[10.5px] text-slate-400">{hint}</span>}
    </label>
  )
}

const inputClass =
  'w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[12.5px] text-slate-800 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-100'

function TaskDialog({
  initial,
  machines,
  technicians,
  categories,
  storeParts,
  onClose,
  onSaved,
  onScheduled
}: {
  initial: TaskInput
  machines: Machine[]
  technicians: Technician[]
  categories: Category[]
  storeParts: PartRow[]
  onClose: () => void
  onSaved: () => void
  onScheduled?: (iso: string) => void
}) {
  const [form, setForm] = useState<TaskInput>(initial)
  const partQty = (partId: number) => form.parts?.find((p) => p.partId === partId)?.qty ?? 0
  const setPartQty = (partId: number, qty: number) => {
    const rest = (form.parts ?? []).filter((p) => p.partId !== partId)
    set('parts', qty > 0 ? [...rest, { partId, qty }] : rest)
  }
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof TaskInput>(key: K, value: TaskInput[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const save = async () => {
    if (form.title.trim().length < 3) {
      setError('Give the task a title of at least 3 characters.')
      return
    }
    if (!form.machineId) {
      setError('Choose the machine this task is for.')
      return
    }
    // The database clamps silently, which is right for a bad import and wrong for a person who has just
    // typed 150 and would never learn that it was corrected behind their back.
    if (!Number.isFinite(form.progress) || form.progress < 0 || form.progress > 100) {
      setError('Progress must be a percentage between 0 and 100.')
      return
    }
    setSaving(true)
    try {
      const res = await window.factooooo.tasks.save({
        ...form,
        progress: Number(form.progress) || 0
      })
      if (res.ok) {
        onSaved()
        if (res.nextDue) onScheduled?.(res.nextDue)
        onClose()
      } else {
        setError(res.error ?? 'Could not save the task')
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err)
      setError(raw.replace(/^Error invoking remote method '[^']+':\s*/, '').replace(/^\w*Error:\s*/, ''))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-title"
        data-testid="task-dialog"
        className="max-h-[92vh] w-full max-w-[720px] overflow-y-auto rounded-xl bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <h2 id="task-title" className="text-[15px] font-semibold text-slate-900">
            {initial.id ? 'Edit task' : 'New maintenance task'}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <Field label="Task">
              <input
                data-testid="task-field-title"
                value={form.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="What has to be done"
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Machine">
            <select
              data-testid="task-field-machine"
              value={form.machineId || ''}
              onChange={(e) => set('machineId', Number(e.target.value))}
              className={inputClass}
            >
              <option value="">Choose a machine…</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} · {m.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Category">
            <select
              value={form.categoryId ?? ''}
              onChange={(e) => set('categoryId', e.target.value ? Number(e.target.value) : null)}
              className={inputClass}
            >
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Assigned technician">
            <select
              data-testid="task-field-technician"
              value={form.technicianId ?? ''}
              onChange={(e) => set('technicianId', e.target.value ? Number(e.target.value) : null)}
              className={inputClass}
            >
              <option value="">Unassigned</option>
              {technicians
                .filter((t) => t.active && t.role === 'technician')
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </Field>

          <Field label="Priority">
            <select
              value={form.priority}
              onChange={(e) => set('priority', e.target.value as TaskInput['priority'])}
              className={inputClass}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </Field>

          <Field label="Planned start">
            <input
              type="date"
              data-testid="task-field-planned-start"
              value={form.plannedStart}
              onChange={(e) => set('plannedStart', e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Planned finish">
            <input
              type="date"
              data-testid="task-field-planned-end"
              value={form.plannedEnd}
              onChange={(e) => set('plannedEnd', e.target.value)}
              className={inputClass}
            />
          </Field>

          <Field label="Repeats" hint="The next job is created when this one is completed">
            <div className="flex gap-1.5">
              <select
                data-testid="task-field-recurrence"
                value={form.recurrence ?? 'none'}
                onChange={(e) => set('recurrence', e.target.value as never)}
                className={`${inputClass} flex-1`}
              >
                <option value="none">Does not repeat</option>
                <option value="days">Every … days</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </select>
              {form.recurrence === 'days' && (
                <input
                  type="number"
                  min={1}
                  max={3650}
                  data-testid="task-field-recurrence-days"
                  value={form.recurrenceDays ?? 30}
                  onChange={(e) => set('recurrenceDays', Number(e.target.value) || 0)}
                  className={`${inputClass} w-[80px]`}
                  placeholder="30"
                />
              )}
            </div>
          </Field>

          <Field label="Actual start" hint="Leave empty until work begins">
            <input
              type="date"
              value={form.actualStart ?? ''}
              onChange={(e) => set('actualStart', e.target.value || null)}
              className={inputClass}
            />
          </Field>
          <Field label="Actual finish" hint="Required when completed">
            <input
              type="date"
              data-testid="task-field-actual-end"
              value={form.actualEnd ?? ''}
              onChange={(e) => set('actualEnd', e.target.value || null)}
              className={inputClass}
            />
          </Field>

          <Field label="Status">
            <select
              data-testid="task-field-status"
              value={form.status}
              onChange={(e) => set('status', e.target.value as TaskInput['status'])}
              className={inputClass}
            >
              <option value="not_started">Not started</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
              <option value="delayed">Delayed</option>
            </select>
          </Field>

          <Field label={`Progress — ${form.progress}%`}>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              data-testid="task-field-progress"
              value={form.progress}
              onChange={(e) => set('progress', Number(e.target.value))}
              className="w-full accent-sky-600"
            />
          </Field>

          {form.status === 'delayed' && (
            <div className="col-span-2">
              <Field label="Why is it delayed?" hint="Required — the reason is the useful part of a delay">
                <input
                  data-testid="task-field-delay"
                  value={form.delayReason ?? ''}
                  onChange={(e) => set('delayReason', e.target.value)}
                  placeholder="Waiting for spare part, machine in production, access blocked…"
                  className={inputClass}
                />
              </Field>
            </div>
          )}

          <div className="col-span-2">
            <Field label="Spare parts used" hint="Deducted from stock when the task is marked completed">
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md border border-slate-200 p-2">
                {storeParts.length === 0 && (
                  <span className="col-span-2 text-[11.5px] text-slate-500">The store list is empty.</span>
                )}
                {storeParts.map((part) => (
                  <label key={part.id} className="flex items-center gap-2 text-[11.5px] text-slate-700">
                    <span className="num w-[64px] shrink-0 font-medium text-slate-800">{part.code}</span>
                    <span className="min-w-0 flex-1 truncate">{part.name}</span>
                    <span className={`num w-[54px] shrink-0 text-right ${part.low ? 'text-amber-600' : 'text-slate-500'}`}>
                      {part.onHand} {part.unit}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={partQty(part.id)}
                      onChange={(e) => setPartQty(part.id, Number(e.target.value) || 0)}
                      data-testid={`task-part-${part.code}`}
                      className="w-[52px] rounded border border-slate-300 px-1 py-0.5 text-right text-[11.5px] focus:border-sky-400 focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            </Field>
          </div>

          <div className="col-span-2">
            <Field label="Description">
              <textarea
                rows={2}
                value={form.description ?? ''}
                onChange={(e) => set('description', e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="col-span-2">
            <Field label="Photo" hint="Proof of work, kept inside the app's data folder">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const picked = await window.factooooo.photos.pick()
                    if (picked.ok && picked.path) set('photoPath', picked.path)
                    else if (!picked.cancelled && picked.error) setError(picked.error)
                  }}
                  data-testid="task-photo"
                  className="flex items-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-1.5 text-[12px] text-slate-700 hover:bg-slate-50"
                >
                  <Camera size={12} />
                  {form.photoPath ? 'Replace photo' : 'Attach photo'}
                </button>
                {form.photoPath && (
                  <>
                    <span className="text-[11.5px] text-emerald-700">Photo attached</span>
                    <button
                      type="button"
                      onClick={() => set('photoPath', null)}
                      className="text-[11.5px] text-slate-500 underline hover:text-slate-800"
                    >
                      remove
                    </button>
                  </>
                )}
              </div>
            </Field>
          </div>

          <div className="col-span-2">
            <Field label="Remarks">
              <input
                value={form.remarks ?? ''}
                onChange={(e) => set('remarks', e.target.value)}
                placeholder="Anything the next person should know"
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        {error && (
          <div role="alert" data-testid="task-error" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-[12px] text-red-700">
            {error}
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-md border border-slate-300 px-3 py-1.5 text-[12.5px] text-slate-600">
            Cancel
          </button>
          <button
            onClick={() => void save()}
            disabled={saving}
            data-testid="task-save"
            className="rounded-md bg-sky-600 px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-sky-700 disabled:opacity-60"
          >
            {saving ? 'Saving…' : initial.id ? 'Save changes' : 'Create task'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function Tasks({
  user,
  focusTaskId,
  pickAt
}: {
  user?: CurrentUser | null
  focusTaskId?: number | null
  pickAt?: number
}) {
  const isTechnician = user?.role === 'technician'
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [machines, setMachines] = useState<Machine[]>([])
  const [technicians, setTechnicians] = useState<Technician[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [storeParts, setStoreParts] = useState<PartRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [status, setStatus] = useState('')
  const [technicianId, setTechnicianId] = useState('')
  const [machineId, setMachineId] = useState('')
  const [query, setQuery] = useState('')

  const [editing, setEditing] = useState<TaskInput | null>(null)
  const [deleting, setDeleting] = useState<TaskRow | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  // Sort is a whitelist key, not a column name: the database decides what it means.
  const [sortBy, setSortBy] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await window.factooooo.tasks.list({
        status: status || null,
        technicianId: technicianId ? Number(technicianId) : null,
        machineId: machineId ? Number(machineId) : null,
        query: query.trim() || null,
        from: from || null,
        to: to || null,
        sortBy,
        sortDir
      })
      setTasks(list)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [status, technicianId, machineId, query, from, to, sortBy, sortDir])

  // A task chosen from Ctrl+K opens straight into its form. `pickAt` makes choosing the same task twice
  // work again, because the id alone does not change.
  useEffect(() => {
    if (!focusTaskId) return
    let alive = true
    void window.factooooo.tasks.get(focusTaskId).then((task) => {
      if (alive && task) setEditing(toInput(task))
    })
    return () => {
      alive = false
    }
  }, [focusTaskId, pickAt])

  // A technician starts on their own list; they can still clear the filter to see the plant.
  useEffect(() => {
    if (isTechnician && user) setTechnicianId(String(user.id))
  }, [isTechnician, user])

  useEffect(() => {
    void window.factooooo.tasks.machines().then(setMachines)
    void window.factooooo.tasks.technicians().then(setTechnicians)
    void window.factooooo.tasks.categories().then(setCategories)
    void window.factooooo.parts.list().then(setStoreParts)
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => void load(), query ? 220 : 0)
    return () => clearTimeout(timer)
  }, [load, query])

  const counts = useMemo(() => {
    const by = { not_started: 0, in_progress: 0, completed: 0, delayed: 0, overdue: 0 }
    for (const t of tasks) {
      by[t.status] += 1
      if (t.overdue) by.overdue += 1
    }
    return by
  }, [tasks])

  const printWorkOrder = async (taskId: number) => {
    setError(null)
    try {
      const res = await window.factooooo.report.workOrder(taskId)
      if (res.ok) setMessage(`Work order saved: ${res.path}`)
      else if (!res.cancelled) setError(res.error ?? 'Could not print the work order')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const remove = async () => {
    if (!deleting) return
    const res = await window.factooooo.tasks.remove(deleting.id)
    setDeleting(null)
    if (!res.ok) setError(res.error ?? 'Could not delete the task')
    await load()
  }

  return (
    <div data-testid="tasks-page" className="mx-auto max-w-[1240px] px-7 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[21px] font-semibold tracking-tight text-slate-900">Tasks</h1>
            <span className="num rounded border border-amber-300 bg-amber-50 px-1.5 py-[2px] text-[9.5px] font-semibold tracking-wider text-amber-700">
              SAMPLE DATA
            </span>
          </div>
          <p className="mt-1 text-[12.5px] text-slate-600">
            {tasks.length} task{tasks.length === 1 ? '' : 's'} · {counts.completed} completed ·{' '}
            {counts.in_progress} in progress · {counts.overdue} overdue
          </p>
        </div>
        {!isTechnician && (
        <button
          onClick={() => setEditing(emptyTask())}
          data-testid="task-new"
          className="flex items-center gap-1.5 rounded-md bg-sky-600 px-3 py-2 text-[12.5px] font-medium text-white hover:bg-sky-700"
        >
          <Plus size={14} />
          New task
        </button>
        )}
      </header>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid="task-search"
            placeholder="Search task, machine or remark…"
            className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-[12.5px] text-slate-800 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-100"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          data-testid="filter-status"
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[12px] text-slate-700"
        >
          <option value="">All statuses</option>
          <option value="not_started">Not started</option>
          <option value="in_progress">In progress</option>
          <option value="completed">Completed</option>
          <option value="delayed">Delayed</option>
        </select>
        <select
          value={technicianId}
          onChange={(e) => setTechnicianId(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[12px] text-slate-700"
        >
          <option value="">All technicians</option>
          {technicians
            .filter((t) => t.role === 'technician')
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
        </select>
        <label className="flex items-center gap-1 text-[11.5px] text-slate-600">
          <span className="hidden lg:inline">Planned</span>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            data-testid="filter-from"
            title="Show work planned on or after this date"
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[12px] text-slate-700"
          />
          <span className="text-slate-400">→</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            data-testid="filter-to"
            title="Show work planned on or before this date"
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[12px] text-slate-700"
          />
        </label>
        {(from || to || sortBy) && (
          <button
            onClick={() => {
              setFrom('')
              setTo('')
              setSortBy(null)
              setSortDir('asc')
            }}
            data-testid="filter-clear"
            className="rounded-md border border-slate-300 px-2 py-1.5 text-[11.5px] text-slate-600 hover:bg-slate-50"
          >
            Clear
          </button>
        )}
        <select
          value={machineId}
          onChange={(e) => setMachineId(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[12px] text-slate-700"
        >
          <option value="">All machines</option>
          {machines.map((m) => (
            <option key={m.id} value={m.id}>
              {m.code}
            </option>
          ))}
        </select>
        {(status || technicianId || machineId || query) && (
          <button
            onClick={() => {
              setStatus('')
              setTechnicianId('')
              setMachineId('')
              setQuery('')
            }}
            className="text-[11.5px] text-slate-500 underline hover:text-slate-800"
          >
            clear
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-[12px] text-red-700">
          {error}
        </div>
      )}
      {!error && message && (
        <div role="status" data-testid="task-message" className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800">
          {message}
        </div>
      )}

      <div className="mt-3 overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Maintenance tasks with planned and actual dates</caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              {(
                [
                  ['Machine', 'machine'],
                  ['Task', 'title'],
                  ['Technician', 'technician'],
                  ['Planned', 'due'],
                  ['Actual', null],
                  ['Progress', 'progress'],
                  ['Priority', 'priority'],
                  ['Status', 'status'],
                  ['', null]
                ] as [string, string | null][]
              ).map(([h, key]) => (
                <th
                  key={h || 'actions'}
                  scope="col"
                  className="whitespace-nowrap px-3 py-2 text-[9.5px] font-semibold uppercase tracking-[0.11em] text-slate-500"
                  aria-sort={key && sortBy === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                >
                  {key ? (
                    <button
                      onClick={() => {
                        if (sortBy === key) setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
                        else {
                          setSortBy(key)
                          setSortDir('asc')
                        }
                      }}
                      data-testid={`sort-${key}`}
                      title={`Sort by ${h.toLowerCase()}`}
                      className="flex items-center gap-1 uppercase tracking-[0.11em] hover:text-slate-800"
                    >
                      {h}
                      <span className={sortBy === key ? 'text-sky-600' : 'text-slate-300'}>
                        {sortBy === key && sortDir === 'desc' ? '▼' : '▲'}
                      </span>
                    </button>
                  ) : (
                    h
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && tasks.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-[12px] text-slate-500">
                  <Loader2 size={14} className="mr-1.5 inline animate-spin" />
                  Loading tasks…
                </td>
              </tr>
            ) : tasks.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-[12px] text-slate-500">
                  No tasks match those filters.
                </td>
              </tr>
            ) : (
              tasks.map((task) => (
                <tr
                  key={task.id}
                  data-testid="task-row"
                  data-due={task.plannedEnd}
                  data-task-id={task.id}
                  className="border-b border-slate-100 last:border-b-0 hover:bg-slate-50/70"
                >
                  <td className="num whitespace-nowrap px-3 py-2.5 text-[11.5px] font-semibold text-slate-800">
                    {task.machineCode}
                  </td>
                  <td className="max-w-[280px] px-3 py-2.5">
                    <div className="truncate text-[12.5px] text-slate-800">{task.title}</div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      {task.categoryName && (
                        <span
                          className="rounded px-1 text-[9.5px] font-medium"
                          style={{ background: `${task.categoryColour}1a`, color: task.categoryColour ?? '#64748b' }}
                        >
                          {task.categoryName}
                        </span>
                      )}
                      {task.photoPath && (
                        <button
                          onClick={() => void window.factooooo.photos.open(task.photoPath!)}
                          data-testid="task-photo-open"
                          title="Open the photo attached to this task"
                          className="rounded border border-slate-200 p-[2px] text-slate-500 hover:text-slate-800"
                        >
                          <Camera size={10} />
                        </button>
                      )}
                      {task.recurrence !== 'none' && (
                        <span
                          className="num rounded bg-sky-50 px-1 text-[9.5px] text-sky-700"
                          title={
                            task.recurrence === 'days'
                              ? `Repeats every ${task.recurrenceDays} days`
                              : `Repeats ${task.recurrence}`
                          }
                        >
                          ↻ {task.recurrence === 'days' ? `${task.recurrenceDays}d` : task.recurrence.slice(0, 2)}
                        </span>
                      )}
                      {task.parts.length > 0 && (
                        <span className="num rounded bg-slate-100 px-1 text-[9.5px] text-slate-600">
                          {task.parts.length} part{task.parts.length === 1 ? '' : 's'}
                        </span>
                      )}
                      {task.delayReason && (
                        <span className="truncate text-[10px] text-red-600" title={task.delayReason}>
                          {task.delayReason}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="truncate px-3 py-2.5 text-[11.5px] text-slate-600">{task.technicianName ?? '—'}</td>
                  <td className="num whitespace-nowrap px-3 py-2.5 text-[11px] text-slate-600">
                    {fmtDate(task.plannedStart)} → {fmtDate(task.plannedEnd)}
                  </td>
                  <td className="num whitespace-nowrap px-3 py-2.5 text-[11px] text-slate-500">
                    {task.actualStart ? fmtDate(task.actualStart) : '—'}
                    {task.actualEnd ? ` → ${fmtDate(task.actualEnd)}` : ''}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full ${
                            task.progress >= 100 ? 'bg-emerald-500' : task.progress > 0 ? 'bg-orange-500' : 'bg-slate-300'
                          }`}
                          style={{ width: `${Math.max(3, task.progress)}%` }}
                        />
                      </div>
                      <span className="num text-[10.5px] text-slate-500">{task.progress}%</span>
                    </div>
                  </td>
                  <td className={`px-3 py-2.5 text-[11px] font-medium capitalize ${PRIORITY_CHIP[task.priority]}`}>
                    {task.priority}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span
                      className={`num rounded px-1.5 py-[2px] text-[9.5px] font-semibold uppercase tracking-wide ring-1 ${STATUS_CHIP[task.status]}`}
                    >
                      {STATUS_LABEL[task.status]}
                    </span>
                    {/* Overdue is a fact on top of the status, not a replacement for it: a delayed job
                        that is also late should say both, or the delay disappears from the screen. */}
                    {task.overdue && (
                      <span className="num ml-1 rounded bg-red-600 px-1.5 py-[2px] text-[9px] font-semibold uppercase tracking-wide text-white">
                        Overdue
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <button
                      onClick={() => void printWorkOrder(task.id)}
                      data-testid="task-print"
                      title="Print this work order"
                      className="mr-1 rounded border border-slate-200 p-1 text-slate-500 hover:border-slate-300 hover:text-slate-800"
                    >
                      <Printer size={11} />
                    </button>
                    <button
                      onClick={() =>
                        setEditing(toInput(task))
                      }
                      data-testid="task-edit"
                      title="Edit this task"
                      className="rounded border border-slate-200 p-1 text-slate-500 hover:border-slate-300 hover:text-slate-800"
                    >
                      <Pencil size={11} />
                    </button>
                    {!isTechnician && (
                    <button
                      onClick={() => setDeleting(task)}
                      data-testid="task-delete"
                      title="Delete this task"
                      className="ml-1 rounded border border-slate-200 p-1 text-slate-400 hover:border-red-200 hover:text-red-600"
                    >
                      <Trash2 size={11} />
                    </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="mt-2 text-[10.5px] text-slate-500">
        Overdue means the planned finish has passed and the task is not completed. Every change is saved
        to the local database immediately.
      </p>

      {editing && (
        <TaskDialog
          initial={editing}
          machines={machines}
          technicians={technicians}
          categories={categories}
          storeParts={storeParts}
          onScheduled={(iso) => setMessage(`Next one scheduled for ${fmtDate(iso)}.`)}
          onClose={() => setEditing(null)}
          onSaved={() => void load()}
        />
      )}

      {deleting && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-slate-900/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            data-testid="delete-dialog"
            className="w-full max-w-[420px] rounded-xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={16} className="mt-[2px] shrink-0 text-red-600" />
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">Delete this task?</h2>
                <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
                  <b>{deleting.title}</b> on {deleting.machineCode} will be removed from the database. This
                  cannot be undone.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setDeleting(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-[12.5px] text-slate-600"
              >
                Keep it
              </button>
              <button
                onClick={() => void remove()}
                data-testid="task-delete-confirm"
                className="rounded-md bg-red-600 px-3 py-1.5 text-[12.5px] font-medium text-white hover:bg-red-700"
              >
                Delete task
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
