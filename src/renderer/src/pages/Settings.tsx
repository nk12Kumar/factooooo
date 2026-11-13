import { useCallback, useEffect, useState } from 'react'
import { Check, Database, Download, Palette, Pencil, Plus, Trash2, Upload, UserCheck, Wrench, X } from 'lucide-react'
import type { Category, Machine, Technician, UiPrefs } from '@shared/types'
import { applyAppearance } from '@/lib/appearance'

/**
 * Settings: the three lists everything else depends on, plus the name that signs the record.
 *
 * Machines, people and categories are edited in place — no separate screens, no save button on the
 * page. Removing something that is still referenced is refused with the reason, because silently
 * deleting history to satisfy a delete button is the worst possible outcome.
 */

type Draft =
  | { entity: 'machine'; id?: number; code: string; name: string; line: string; location: string; criticality: string }
  | { entity: 'person'; id?: number; name: string; role: 'supervisor' | 'technician'; active: boolean }
  | { entity: 'category'; id?: number; name: string; colour: string }

const input =
  'w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[12.5px] text-slate-800 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-100'

export default function Settings() {
  const [machines, setMachines] = useState<Machine[]>([])
  const [people, setPeople] = useState<Technician[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [technician, setTechnician] = useState('Operator')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [where, setWhere] = useState<{ dir: string; db: string; bytes: number } | null>(null)
  const [ui, setUi] = useState<UiPrefs>({ theme: 'light', accent: 'teal', density: 'comfortable' })
  const [restoring, setRestoring] = useState(false)
  const [demoCount, setDemoCount] = useState(0)
  const [clearing, setClearing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [m, p, c, s] = await Promise.all([
      window.factooooo.tasks.machines(),
      window.factooooo.tasks.technicians(),
      window.factooooo.tasks.categories(),
      window.factooooo.settings.get()
    ])
    setMachines(m)
    setPeople(p)
    setCategories(c)
    setTechnician(s.technician)
    if (s.ui) setUi(s.ui)
  }, [])

  useEffect(() => {
    void window.factooooo.data.location().then(setWhere)
    void window.factooooo.tasks.demoCount().then(setDemoCount)
    void load()
  }, [load])

  /** Appearance applies on click, then is saved. Nobody should have to press "apply" to see a theme. */
  const chooseUi = async (patch: Partial<UiPrefs>) => {
    const next = { ...ui, ...patch }
    setUi(next)
    applyAppearance(next)
    try {
      await window.factooooo.settings.setUi(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const clearSample = async () => {
    setError(null)
    setMessage(null)
    try {
      const res = await window.factooooo.tasks.clearDemo()
      setClearing(false)
      if (res.ok) {
        setMessage(`Removed ${res.removed} sample work order${res.removed === 1 ? '' : 's'}. Your own work was not touched.`)
        setDemoCount(0)
        void load()
      } else {
        setError(res.error ?? 'Nothing was removed.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const doBackup = async () => {
    setError(null)
    setMessage(null)
    try {
      const res = await window.factooooo.data.backup()
      if (res.ok) setMessage(`Backup saved: ${res.path}`)
      else if (!res.cancelled) setError(res.error ?? 'The backup could not be written.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const doRestore = async () => {
    setError(null)
    setMessage(null)
    setRestoring(false)
    try {
      const res = await window.factooooo.data.restore()
      if (res.ok) setMessage('Restored. The app is restarting with the backup.')
      else if (!res.cancelled) setError(res.error ?? 'The backup could not be restored.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const saveTechnicianName = async () => {
    const next = await window.factooooo.settings.setTechnician(technician)
    setTechnician(next.technician)
    setMessage(`Records will be signed by ${next.technician}`)
  }

  const save = async () => {
    if (!draft) return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const { entity, ...fields } = draft
      const res = await window.factooooo.master.save(entity, fields)
      if (res.ok) {
        setDraft(null)
        setMessage('Saved')
        await load()
      } else {
        setError(res.error ?? 'Could not save')
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async (entity: Draft['entity'], id: number, label: string) => {
    setError(null)
    setMessage(null)
    const res = await window.factooooo.master.remove(entity, id)
    if (res.ok) {
      setMessage(res.error ?? `${label} removed`)
      await load()
    } else {
      setError(res.error ?? 'Could not remove')
    }
  }

  return (
    <div data-testid="settings-page" className="mx-auto max-w-[1080px] px-7 py-6">
      <header>
        <div className="flex items-center gap-2.5">
          <h1 className="text-[21px] font-semibold tracking-tight text-slate-900">Settings</h1>
          <span className="num rounded border border-amber-300 bg-amber-50 px-1.5 py-[2px] text-[9.5px] font-semibold tracking-wider text-amber-700">
            SAMPLE DATA
          </span>
        </div>
        <p className="mt-1 max-w-[680px] text-[12.5px] leading-relaxed text-slate-600">
          The machines, people and categories that every other screen uses. Replace the sample plant with
          your own — nothing else needs setting up.
        </p>
      </header>

      {(message || error) && (
        <div
          role={error ? 'alert' : 'status'}
          data-testid={error ? 'settings-error' : 'settings-message'}
          className={`mt-3 rounded-md px-3 py-2 text-[12px] ${error ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}
        >
          {error ?? message}
        </div>
      )}

      {/* appearance */}
      <section className="mt-4 rounded-xl bg-white p-4 ring-1 ring-slate-200" data-testid="settings-appearance">
        <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
          <Palette size={13} className="text-slate-400" /> Appearance
        </h2>
        <p className="mt-0.5 text-[11.5px] text-slate-500">
          Saved with the database, so a restored backup looks the way it did.
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <span className="eyebrow block pb-1">Theme</span>
            <div className="flex gap-1">
              {(['light', 'dark', 'system'] as const).map((choice) => (
                <button
                  key={choice}
                  onClick={() => void chooseUi({ theme: choice })}
                  data-testid={`ui-theme-${choice}`}
                  className={`flex-1 rounded-md border px-2 py-1.5 text-[11.5px] capitalize ${
                    ui.theme === choice
                      ? 'border-sky-300 bg-sky-50 font-medium text-slate-900'
                      : 'border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {choice === 'system' ? 'Follow Windows' : choice}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="eyebrow block pb-1">Accent</span>
            <div className="flex gap-1.5">
              {(
                [
                  ['teal', '#2dd4bf'],
                  ['blue', '#38bdf8'],
                  ['violet', '#a78bfa'],
                  ['amber', '#fbbf24']
                ] as const
              ).map(([choice, colour]) => (
                <button
                  key={choice}
                  onClick={() => void chooseUi({ accent: choice })}
                  data-testid={`ui-accent-${choice}`}
                  title={choice}
                  aria-label={`Accent ${choice}`}
                  className={`h-8 w-8 rounded-full border-2 ${
                    ui.accent === choice ? 'border-slate-800' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: colour }}
                />
              ))}
            </div>
          </div>

          <div>
            <span className="eyebrow block pb-1">Row spacing</span>
            <div className="flex gap-1">
              {(['comfortable', 'compact'] as const).map((choice) => (
                <button
                  key={choice}
                  onClick={() => void chooseUi({ density: choice })}
                  data-testid={`ui-density-${choice}`}
                  className={`flex-1 rounded-md border px-2 py-1.5 text-[11.5px] capitalize ${
                    ui.density === choice
                      ? 'border-sky-300 bg-sky-50 font-medium text-slate-900'
                      : 'border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {choice}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* who signs the record */}
      <section className="mt-4 rounded-xl bg-white p-4 ring-1 ring-slate-200">
        <h2 className="text-[13px] font-semibold text-slate-900">Signed by</h2>
        <p className="mt-0.5 text-[11.5px] text-slate-500">
          The name written into every completion, delay and remark.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            value={technician}
            onChange={(e) => setTechnician(e.target.value)}
            data-testid="settings-technician"
            maxLength={60}
            className={`${input} max-w-[240px]`}
          />
          <button
            onClick={() => void saveTechnicianName()}
            className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-slate-800"
          >
            <Check size={12} /> Save name
          </button>
        </div>
      </section>

      {/* where the data lives, and how to keep a copy */}
      <section className="mt-4 rounded-xl bg-white p-4 ring-1 ring-slate-200" data-testid="settings-data">
        <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
          <Database size={13} className="text-slate-400" /> Your data
        </h2>
        <p className="mt-0.5 text-[11.5px] text-slate-500">
          Everything is stored in one file on this computer. Nothing is sent anywhere.
        </p>
        <div className="mt-2 rounded-md bg-slate-50 px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-[0.1em] text-slate-500">File</div>
          <div className="num mt-0.5 select-all break-all text-[11px] text-slate-800" data-testid="settings-data-path">
            {where?.db ?? '…'}
          </div>
          {where && (
            <div className="num mt-0.5 text-[10.5px] text-slate-500">
              {Math.max(1, Math.round(where.bytes / 1024))} KB · updated as you work
            </div>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            onClick={() => void doBackup()}
            data-testid="settings-backup"
            className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-slate-800"
          >
            <Download size={12} /> Back up now
          </button>
          <button
            onClick={() => setRestoring(true)}
            data-testid="settings-restore"
            className="flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Upload size={12} /> Restore a backup
          </button>
          <span className="text-[11px] text-slate-500">A backup is a single file you can copy to a USB stick.</span>
        </div>

        {demoCount > 0 && !clearing && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-2.5 py-2">
            <span className="text-[11.5px] text-amber-900">
              {demoCount} sample work order{demoCount === 1 ? '' : 's'} from the demonstration plant are still here.
            </span>
            <button
              onClick={() => setClearing(true)}
              data-testid="settings-clear-demo"
              className="rounded border border-amber-400 px-2 py-1 text-[11.5px] font-medium text-amber-900 hover:bg-amber-100"
            >
              Remove them
            </button>
          </div>
        )}

        {clearing && (
          <div role="dialog" className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2">
            <p className="text-[12px] font-medium text-amber-900">Remove {demoCount} sample work orders?</p>
            <p className="mt-0.5 text-[11.5px] text-amber-800">
              Only the demonstration rows go: anything you typed yourself stays, and your machines, people and
              categories are untouched. Take a backup first if you are unsure.
            </p>
            <div className="mt-1.5 flex gap-2">
              <button
                onClick={() => void clearSample()}
                data-testid="settings-clear-demo-confirm"
                className="rounded bg-amber-700 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-amber-800"
              >
                Remove the sample work
              </button>
              <button
                onClick={() => setClearing(false)}
                className="rounded border border-amber-400 px-2.5 py-1 text-[11.5px] text-amber-900 hover:bg-amber-100"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {restoring && (
          <div role="dialog" className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2">
            <p className="text-[12px] font-medium text-amber-900">Replace everything with the backup?</p>
            <p className="mt-0.5 text-[11.5px] text-amber-800">
              The current data is copied to a dated file first, then the app restarts with the backup.
            </p>
            <div className="mt-1.5 flex gap-2">
              <button
                onClick={() => void doRestore()}
                data-testid="settings-restore-confirm"
                className="rounded bg-amber-700 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-amber-800"
              >
                Restore and restart
              </button>
              <button
                onClick={() => setRestoring(false)}
                className="rounded border border-amber-400 px-2.5 py-1 text-[11.5px] text-amber-900 hover:bg-amber-100"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* machines */}
      <section className="mt-4 rounded-xl bg-white ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
          <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
            <Wrench size={13} className="text-slate-400" /> Machines
            <span className="num text-[11px] font-normal text-slate-500">({machines.length})</span>
          </h2>
          <button
            onClick={() =>
              setDraft({ entity: 'machine', code: '', name: '', line: '', location: '', criticality: 'medium' })
            }
            data-testid="machine-add"
            className="flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-[11.5px] text-slate-700 hover:bg-slate-50"
          >
            <Plus size={11} /> Add machine
          </button>
        </div>

        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-slate-50">
              {['Code', 'Name', 'Line', 'Location', 'Criticality', ''].map((h, i) => (
                <th
                  key={h || `m-${i}`}
                  scope="col"
                  className="px-4 py-1.5 text-[9.5px] font-semibold uppercase tracking-[0.11em] text-slate-500"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {machines.map((m) => (
              <tr key={m.id} data-testid="machine-row" className="border-t border-slate-100">
                <td className="num px-4 py-2 text-[11.5px] font-semibold text-slate-800">{m.code}</td>
                <td className="px-4 py-2 text-[12px] text-slate-700">{m.name}</td>
                <td className="px-4 py-2 text-[11.5px] text-slate-600">{m.line}</td>
                <td className="px-4 py-2 text-[11.5px] text-slate-500">{m.location ?? '—'}</td>
                <td className="px-4 py-2 text-[11px] capitalize text-slate-600">{m.criticality}</td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  <button
                    onClick={() =>
                      setDraft({
                        entity: 'machine',
                        id: m.id,
                        code: m.code,
                        name: m.name,
                        line: m.line,
                        location: m.location ?? '',
                        criticality: m.criticality
                      })
                    }
                    data-testid="machine-edit"
                    className="rounded border border-slate-200 p-1 text-slate-500 hover:text-slate-800"
                    title="Edit"
                  >
                    <Pencil size={10.5} />
                  </button>
                  <button
                    onClick={() => void remove('machine', m.id, m.code)}
                    data-testid="machine-delete"
                    className="ml-1 rounded border border-slate-200 p-1 text-slate-400 hover:border-red-200 hover:text-red-600"
                    title="Delete"
                  >
                    <Trash2 size={10.5} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* people */}
      <section className="mt-4 rounded-xl bg-white ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
          <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
            <UserCheck size={13} className="text-slate-400" /> Technicians &amp; supervisors
            <span className="num text-[11px] font-normal text-slate-500">({people.length})</span>
          </h2>
          <button
            onClick={() => setDraft({ entity: 'person', name: '', role: 'technician', active: true })}
            data-testid="person-add"
            className="flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-[11.5px] text-slate-700 hover:bg-slate-50"
          >
            <Plus size={11} /> Add person
          </button>
        </div>

        <ul className="divide-y divide-slate-100">
          {people.map((p) => (
            <li key={p.id} data-testid="person-row" className="flex items-center gap-2 px-4 py-2">
              <span className="w-[180px] truncate text-[12.5px] text-slate-800">{p.name}</span>
              <span
                className={`num rounded px-1.5 py-[2px] text-[9.5px] font-semibold uppercase tracking-wide ${
                  p.role === 'supervisor' ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {p.role}
              </span>
              {!p.active && <span className="text-[10.5px] text-slate-400">inactive</span>}
              <span className="ml-auto flex gap-1">
                <button
                  onClick={() =>
                    setDraft({ entity: 'person', id: p.id, name: p.name, role: p.role, active: p.active })
                  }
                  className="rounded border border-slate-200 p-1 text-slate-500 hover:text-slate-800"
                  title="Edit"
                >
                  <Pencil size={10.5} />
                </button>
                <button
                  onClick={() => void remove('person', p.id, p.name)}
                  className="rounded border border-slate-200 p-1 text-slate-400 hover:border-red-200 hover:text-red-600"
                  title="Delete"
                >
                  <Trash2 size={10.5} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* categories */}
      <section className="mt-4 rounded-xl bg-white ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
          <h2 className="text-[13px] font-semibold text-slate-900">
            Maintenance categories <span className="num text-[11px] font-normal text-slate-500">({categories.length})</span>
          </h2>
          <button
            onClick={() => setDraft({ entity: 'category', name: '', colour: '#64748b' })}
            data-testid="category-add"
            className="flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-[11.5px] text-slate-700 hover:bg-slate-50"
          >
            <Plus size={11} /> Add category
          </button>
        </div>

        <ul className="flex flex-wrap gap-2 p-4">
          {categories.map((c) => (
            <li
              key={c.id}
              data-testid="category-row"
              className="flex items-center gap-2 rounded-full px-2.5 py-1 text-[11.5px]"
              style={{ background: `${c.colour}1a`, color: c.colour }}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: c.colour }} />
              {c.name}
              <button
                onClick={() => setDraft({ entity: 'category', id: c.id, name: c.name, colour: c.colour })}
                className="text-current opacity-60 hover:opacity-100"
                title="Edit"
              >
                <Pencil size={9.5} />
              </button>
              <button
                onClick={() => void remove('category', c.id, c.name)}
                className="text-current opacity-60 hover:opacity-100"
                title="Delete"
              >
                <X size={10} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-3 text-[10.5px] text-slate-500">
        A machine or person that still has tasks cannot be deleted — the reason is shown instead, and
        marking a person inactive keeps their history intact.
      </p>

      {draft && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-slate-900/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            data-testid="master-dialog"
            className="w-full max-w-[460px] rounded-xl bg-white p-5 shadow-2xl"
          >
            <h2 className="text-[14px] font-semibold text-slate-900">
              {draft.id ? 'Edit' : 'Add'}{' '}
              {draft.entity === 'machine' ? 'machine' : draft.entity === 'person' ? 'person' : 'category'}
            </h2>

            <div className="mt-3 space-y-2.5">
              {draft.entity === 'machine' && (
                <>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">Code</span>
                    <input
                      autoFocus
                      value={draft.code}
                      onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                      data-testid="master-field-code"
                      placeholder="MC-07"
                      className={input}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">Name</span>
                    <input
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      data-testid="master-field-name"
                      placeholder="Hydraulic power unit"
                      className={input}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">Line / area</span>
                    <input
                      value={draft.line}
                      onChange={(e) => setDraft({ ...draft, line: e.target.value })}
                      data-testid="master-field-line"
                      placeholder="Line A"
                      className={input}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">Location</span>
                      <input
                        value={draft.location}
                        onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                        className={input}
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">Criticality</span>
                      <select
                        value={draft.criticality}
                        onChange={(e) => setDraft({ ...draft, criticality: e.target.value })}
                        className={input}
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="critical">Critical</option>
                      </select>
                    </label>
                  </div>
                </>
              )}

              {draft.entity === 'person' && (
                <>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">Name</span>
                    <input
                      autoFocus
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      data-testid="master-field-name"
                      className={input}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">Role</span>
                    <select
                      value={draft.role}
                      onChange={(e) => setDraft({ ...draft, role: e.target.value as 'supervisor' | 'technician' })}
                      className={input}
                    >
                      <option value="technician">Technician</option>
                      <option value="supervisor">Supervisor</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-[12px] text-slate-700">
                    <input
                      type="checkbox"
                      checked={draft.active}
                      onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
                    />
                    Active (appears when assigning tasks)
                  </label>
                </>
              )}

              {draft.entity === 'category' && (
                <>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">Name</span>
                    <input
                      autoFocus
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      data-testid="master-field-name"
                      className={input}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">Colour</span>
                    <input
                      type="color"
                      value={draft.colour}
                      onChange={(e) => setDraft({ ...draft, colour: e.target.value })}
                      className="h-8 w-16 rounded border border-slate-300"
                    />
                  </label>
                </>
              )}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setDraft(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-[12.5px] text-slate-600"
              >
                Cancel
              </button>
              <button
                onClick={() => void save()}
                disabled={busy}
                data-testid="master-save"
                className="rounded-md bg-sky-600 px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-sky-700 disabled:opacity-60"
              >
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
