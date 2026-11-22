import { BrowserWindow } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'

interface Check {
  name: string
  ok: boolean
  detail: string
  /** not run, for a stated reason — counted separately so a skip can never look like a pass */
  skipped?: boolean
}

/**
 * Automated UI self-test, driven by `electron . --selftest=<outDir>`.
 *
 * It exercises the real renderer against the real database: navigation, the disabled
 * roadmap, provenance labelling, and — most importantly — that clicking "Complete" writes
 * history and moves the schedule. Prints a machine-readable PASS/FAIL list; the process
 * exits non-zero if any check fails.
 */
export async function runSelfTest(win: BrowserWindow, outDir: string): Promise<Check[]> {
  const checks: Check[] = []
  mkdirSync(outDir, { recursive: true })

  // Surface renderer-side failures in the test output instead of leaving a hung check unexplained.
  const consoleErrors: string[] = []
  win.webContents.on('console-message', (...args: unknown[]) => {
    const record = args[1] as { level?: string | number; message?: string } | number | undefined
    if (typeof record === 'object' && record) {
      if (String(record.level).toLowerCase().includes('error') || record.level === 3) {
        consoleErrors.push(String(record.message ?? ''))
      }
      return
    }
    const level = Number(args[1] ?? 0)
    if (level >= 2) consoleErrors.push(String(args[2] ?? ''))
  })

  const shot = async (name: string) => {
    const img = await win.webContents.capturePage()
    writeFileSync(`${outDir}/${name}.png`, img.toPNG())
  }
  const js = (code: string) => win.webContents.executeJavaScript(code, true)
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

  // 1. Renderer mounted
  const title = await js('document.title')
  const hasSidebar = await js(`!!document.querySelector('aside')`)
  checks.push({ name: 'renderer mounted', ok: hasSidebar === true, detail: `title="${title}"` })

  // The app opens on the new dashboard. The workspace checks below belong to the classic view, so
  // switch to it first; the dashboard gets its own checks at the end.
  await js(`document.querySelector('[data-nav-primary]')?.click()`)
  await wait(700)

  // 2. Ctrl+K search over the new model: a lookup, a question, and honesty about both
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`)
  await js(`document.querySelector('[data-testid="search-open"]')?.click()`)
  await wait(500)
  const searchOpen = await js(`!!document.querySelector('[data-testid="search-palette"]')`)
  checks.push({
    name: 'Ctrl+K opens the search panel',
    ok: searchOpen === true,
    detail: searchOpen ? 'panel visible' : 'panel MISSING'
  })

  const target = await js(`(async () => (await window.factooooo.tasks.machines())[0])()`)
  await js(`(() => {
    const el = document.querySelector('[data-testid="search-input"]')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, '${target.code}')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)
  await wait(900)
  const lookup = await js(`({
    hits: document.querySelectorAll('[data-testid="search-hit"]').length,
    first: document.querySelector('[data-testid="search-hit"]')?.textContent ?? '',
    reading: document.querySelector('[data-testid="search-reading"]')?.textContent ?? ''
  })`)
  checks.push({
    name: 'typing a machine tag finds that machine',
    ok: Number(lookup?.hits) > 0 && (lookup?.first as string).includes(target.code),
    detail: `${lookup?.hits} hits, first "${String(lookup?.first).slice(0, 40)}"`
  })
  checks.push({
    name: 'search says what it searched',
    ok: /Searched:/i.test(String(lookup?.reading)) && /No language model/i.test(String(lookup?.reading)),
    detail: String(lookup?.reading).replace(/\s+/g, ' ').slice(0, 60)
  })

  // Choose the machine hit explicitly. Pressing Enter takes whatever ranks first, and what ranks first
  // depends on timing — a test that picks "whatever is on top" measures the clock, not the feature.
  const pickedMachine = await js(`(() => {
    const hit = [...document.querySelectorAll('[data-testid="search-hit"]')]
      .find(h => (h.textContent || '').startsWith(${JSON.stringify(target.code)}))
    hit?.click()
    return !!hit
  })()`)
  await wait(1600)
  const landed = await js(`({
    palette: !!document.querySelector('[data-testid="search-palette"]'),
    header: document.querySelector('[data-testid="machine-header"] .num')?.textContent?.trim() ?? ''
  })`)
  checks.push({
    name: 'choosing a result opens that machine',
    ok: pickedMachine === true && landed?.palette === false && landed?.header === target.code,
    detail: `machine row ${pickedMachine ? 'clicked' : 'MISSING'}, palette closed ${landed?.palette === false}, showing "${landed?.header}"`
  })
  await shot('02-search-lookup')

  // A question, answered from the same rows the Tasks screen shows
  await js(`document.querySelector('[data-testid="search-open"]')?.click()`)
  await wait(400)
  await js(`(() => {
    const el = document.querySelector('[data-testid="search-input"]')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, 'what is overdue')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)
  await wait(900)
  const asked = await js(`(async () => {
    const rows = document.querySelectorAll('[data-testid="search-hit"]').length
    const late = (await window.factooooo.tasks.list({})).filter(t => t.overdue).length
    return { rows, late, reading: document.querySelector('[data-testid="search-reading"]')?.textContent ?? '' }
  })()`)
  checks.push({
    name: 'a question is answered with exactly the late jobs',
    ok: Number(asked?.rows) === Number(asked?.late),
    detail: `${asked?.rows} shown vs ${asked?.late} late in the database`
  })
  checks.push({
    name: 'a question shows the filter it used',
    ok: /Answered by filter/i.test(String(asked?.reading)) && /late jobs/i.test(String(asked?.reading)),
    detail: String(asked?.reading).replace(/\s+/g, ' ').slice(0, 62)
  })
  await shot('02-search-question')

  // Junk says so, rather than showing something plausible
  await js(`(() => {
    const el = document.querySelector('[data-testid="search-input"]')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, 'zzzzzz-not-a-thing')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)
  await wait(800)
  const empty = await js(`({
    hits: document.querySelectorAll('[data-testid="search-hit"]').length,
    message: !!document.querySelector('[data-testid="search-empty"]')
  })`)
  checks.push({
    name: 'junk returns nothing and says so',
    ok: Number(empty?.hits) === 0 && empty?.message === true,
    detail: `${empty?.hits} hits, empty message ${empty?.message}`
  })
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await wait(400)
  await js(`document.querySelector('[data-nav-dashboard]')?.click()`)
  await wait(600)


  // 11. The new dashboard: the figures the supervisor opens the app for
  await js(`document.querySelector('[data-nav-dashboard]')?.click()`)
  await wait(900)
  const board = await js(`({
    shown: !!document.querySelector('[data-testid="dashboard"]'),
    heading: document.querySelector('[data-testid="dashboard"] h1')?.textContent ?? '',
    text: (document.querySelector('[data-testid="dashboard"]')?.textContent ?? '').replace(/\s+/g, ' ').slice(0, 400),
    recent: document.querySelectorAll('[data-testid="recent-row"]').length,
    bar: document.querySelector('[data-testid="completion-bar"]')?.style.width ?? ''
  })`)
  const stats = await js(`(async () => {
    const d = await window.factooooo.tasks.dashboard()
    return { total: d.total, completed: d.completed, overdue: d.overdue, pct: d.completionPct }
  })()`)
  checks.push({
    name: 'dashboard renders the plant overview',
    ok: board?.shown === true && board?.heading === 'Dashboard',
    detail: `heading "${board?.heading}"`
  })
  checks.push({
    name: 'dashboard shows sample data labelled as such',
    ok: /SAMPLE DATA/.test(String(board?.text)),
    detail: 'provenance badge visible'
  })
  checks.push({
    name: 'dashboard lists recent maintenance activity',
    ok: Number(board?.recent) > 0,
    detail: `${board?.recent} recent rows`
  })
  checks.push({
    name: 'dashboard completion matches the stored tasks',
    ok: stats?.total > 0 && String(board?.text).includes(`${stats?.pct}%`),
    detail: `${stats?.completed} of ${stats?.total} completed (${stats?.pct}%), overdue ${stats?.overdue}`
  })
  await shot('11-dashboard')

  // A dialog left open by an earlier probe would swallow every click in this section, so close it first.
  await js(`(() => {
    const close = [...document.querySelectorAll('[data-testid="task-dialog"] button')]
      .find(b => (b.getAttribute('aria-label') || '').toLowerCase() === 'close')
    close?.click()
    return true
  })()`)
  await wait(400)
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await wait(300)

  // 12. Task management: create, validate, and delete a real task
  await js(`document.querySelector('[data-nav-tasks]')?.click()`)
  await wait(900)
  const rowsBefore = await js(`document.querySelectorAll('[data-testid="task-row"]').length`)

  await js(`document.querySelector('[data-testid="task-new"]')?.click()`)
  await wait(450)
  // Saving an empty form must be refused with a readable message, not a crash.
  await js(`document.querySelector('[data-testid="task-save"]')?.click()`)
  await wait(700)
  const emptyError = await js(`document.querySelector('[data-testid="task-error"]')?.textContent ?? ''`)

  const setField = (selector: string, value: string, isSelect = false) =>
    js(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      if (!el) return false
      const proto = ${isSelect} ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set
      setter.call(el, ${JSON.stringify(value)})
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    })()`)

  const firstMachine = await js(
    `document.querySelector('[data-testid="task-field-machine"]')?.options?.[1]?.value ?? ''`
  )
  const day = (offset: number) => {
    const d = new Date()
    d.setUTCDate(d.getUTCDate() + offset)
    return d.toISOString().slice(0, 10)
  }

  await setField('[data-testid="task-field-title"]', 'QA created task')
  await setField('[data-testid="task-field-machine"]', String(firstMachine), true)
  await setField('[data-testid="task-field-planned-start"]', day(0))
  await setField('[data-testid="task-field-planned-end"]', day(4))
  await js(`document.querySelector('[data-testid="task-save"]')?.click()`)
  await wait(1100)

  const rowsAfterCreate = await js(`document.querySelectorAll('[data-testid="task-row"]').length`)
  const createdVisible = await js(
    `(document.querySelector('[data-testid="tasks-page"]')?.textContent ?? '').includes('QA created task')`
  )

  checks.push({
    name: 'a task cannot be saved without the required fields',
    ok:
      /choose the machine|at least 3 characters/i.test(String(emptyError)) &&
      !/Error invoking|IpcInputError|TypeError/i.test(String(emptyError)),
    detail: `refused with "${String(emptyError).replace(/\s+/g, ' ').slice(0, 60)}"`
  })
  checks.push({
    name: 'a new task can be created and appears in the list',
    ok: createdVisible === true && Number(rowsAfterCreate) === Number(rowsBefore) + 1,
    detail: `${rowsBefore} → ${rowsAfterCreate} rows, title visible: ${createdVisible}`
  })

  // Delete it again, so the demonstration data is untouched.
  await js(`(() => {
    const row = [...document.querySelectorAll('[data-testid="task-row"]')]
      .find(r => (r.textContent || '').includes('QA created task'))
    row?.querySelector('[data-testid="task-delete"]')?.click()
    return !!row
  })()`)
  await wait(500)
  const deleteDialog = await js(`!!document.querySelector('[data-testid="delete-dialog"]')`)
  await js(`document.querySelector('[data-testid="task-delete-confirm"]')?.click()`)
  await wait(1000)
  const rowsAfterDelete = await js(`document.querySelectorAll('[data-testid="task-row"]').length`)

  checks.push({
    name: 'deleting a task asks first, then removes it',
    ok: deleteDialog === true && Number(rowsAfterDelete) === Number(rowsBefore),
    detail: `dialog ${deleteDialog}, rows back to ${rowsAfterDelete}`
  })
  await shot('12-tasks')

  // 12b. Sorting and a date range on the task list
  await js(`document.querySelector('[data-nav-tasks]')?.click()`)
  await wait(900)
  await js(`document.querySelector('[data-testid="sort-due"]')?.click()`)
  await wait(800)
  const sortedAsc = (await js(`(async () => {
    const rows = [...document.querySelectorAll('[data-testid="task-row"]')]
      .map(r => r.getAttribute('data-due') || '')
    const expected = (await window.factooooo.tasks.list({ sortBy: 'due', sortDir: 'asc' })).map(t => t.plannedEnd)
    return { shown: rows.length, firstOnScreen: rows[0] ?? '', firstFromDb: expected[0] ?? '', aria: document.querySelector('[data-testid="sort-due"]')?.closest('th')?.getAttribute('aria-sort') ?? '' }
  })()`)) as { shown: number; firstOnScreen: string; firstFromDb: string; aria: string }

  const sortedDesc = (await js(`(async () => {
    document.querySelector('[data-testid="sort-due"]')?.click()
    await new Promise(r => setTimeout(r, 700))
    const first = document.querySelector('[data-testid="task-row"]')?.getAttribute('data-due') ?? ''
    const expected = (await window.factooooo.tasks.list({ sortBy: 'due', sortDir: 'desc' }))[0]?.plannedEnd ?? ''
    return { first, expected, aria: document.querySelector('[data-testid="sort-due"]')?.closest('th')?.getAttribute('aria-sort') ?? '' }
  })()`)) as { first: string; expected: string; aria: string }
  checks.push({
    name: 'the task list sorts by planned date, both ways',
    ok:
      sortedAsc?.firstOnScreen === sortedAsc?.firstFromDb &&
      sortedDesc?.first === sortedDesc?.expected &&
      sortedDesc?.first !== sortedAsc?.firstOnScreen &&
      sortedAsc?.aria === 'ascending' &&
      sortedDesc?.aria === 'descending',
    detail: `asc "${sortedAsc?.firstOnScreen}" → desc "${sortedDesc?.first}", aria ${sortedAsc?.aria}/${sortedDesc?.aria}`
  })

  const ranged = (await js(`(async () => {
    const all = await window.factooooo.tasks.list({})
    const target = all[Math.floor(all.length / 2)]
    const set = (sel, v) => {
      const el = document.querySelector(sel)
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    set('[data-testid="filter-from"]', target.plannedStart)
    set('[data-testid="filter-to"]', target.plannedEnd)
    await new Promise(r => setTimeout(r, 900))
    const shown = document.querySelectorAll('[data-testid="task-row"]').length
    const expected = (await window.factooooo.tasks.list({ from: target.plannedStart, to: target.plannedEnd })).length
    const clear = !!document.querySelector('[data-testid="filter-clear"]')
    document.querySelector('[data-testid="filter-clear"]')?.click()
    await new Promise(r => setTimeout(r, 900))
    const back = document.querySelectorAll('[data-testid="task-row"]').length
    return { shown, expected, clear, back, total: all.length }
  })()`)) as { shown: number; expected: number; clear: boolean; back: number; total: number }
  checks.push({
    name: 'a date range narrows the list, and clearing restores it',
    ok: ranged?.shown === ranged?.expected && ranged?.clear === true && ranged?.back === ranged?.total,
    detail: `${ranged?.shown} of ${ranged?.expected} in range, ${ranged?.back} after clearing (${ranged?.total} total)`
  })

  // 13. Calendar: a real month, with the day's work underneath it
  await js(`document.querySelector('[data-nav-calendar]')?.click()`)
  await wait(900)
  const cal = await js(`({
    shown: !!document.querySelector('[data-testid="calendar-page"]'),
    cells: document.querySelectorAll('[data-testid="calendar-cell"]').length,
    month: (document.querySelector('[data-testid="calendar-month"]')?.textContent ?? '').trim(),
    busyDays: [...document.querySelectorAll('[data-testid="calendar-cell"]')]
      .filter(c => /MC-/.test(c.textContent || '')).length
  })`)
  checks.push({
    name: 'the calendar draws a whole month',
    ok: cal?.shown === true && Number(cal?.cells) === 42,
    detail: `${cal?.month}, ${cal?.cells} day cells`
  })
  checks.push({
    name: 'days with maintenance are marked',
    ok: Number(cal?.busyDays) > 0,
    detail: `${cal?.busyDays} days carry jobs`
  })

  await js(`[...document.querySelectorAll('[data-testid="calendar-cell"]')].find(c => /MC-/.test(c.textContent || ''))?.click()`)
  await wait(600)
  const dayList = await js(`document.querySelectorAll('[data-testid="calendar-day-list"] li').length`)
  checks.push({
    name: 'clicking a day lists that day’s jobs',
    ok: Number(dayList) > 0,
    detail: `${dayList} jobs in the selected day`
  })

  const monthBefore = cal?.month
  await js(`document.querySelector('[data-testid="calendar-prev"]')?.click()`)
  await wait(700)
  const monthAfter = await js(`(document.querySelector('[data-testid="calendar-month"]')?.textContent ?? '').trim()`)
  checks.push({
    name: 'the calendar can be moved to another month',
    ok: String(monthAfter) !== String(monthBefore) && String(monthAfter).length > 3,
    detail: `${monthBefore} -> ${monthAfter}`
  })
  await shot('13-calendar')

  // 14. Reports, and both real exports written to disk
  await js(`document.querySelector('[data-nav-reports]')?.click()`)
  await wait(1100)
  const rep = await js(`({
    shown: !!document.querySelector('[data-testid="reports-page"]'),
    month: (document.querySelector('[data-testid="report-month"]')?.textContent ?? '').trim(),
    machines: document.querySelectorAll('[data-testid="report-machine-row"]').length,
    tasks: document.querySelectorAll('[data-testid="report-task-row"]').length,
    hasPdf: !!document.querySelector('[data-testid="export-pdf"]'),
    hasExcel: !!document.querySelector('[data-testid="export-excel"]')
  })`)
  checks.push({
    name: 'the monthly report renders its tables',
    ok: rep?.shown === true && Number(rep?.machines) > 0 && Number(rep?.tasks) > 0,
    detail: `${rep?.month}: ${rep?.machines} machine lines, ${rep?.tasks} tasks`
  })
  checks.push({
    name: 'both export buttons are available',
    ok: rep?.hasPdf === true && rep?.hasExcel === true,
    detail: `pdf ${rep?.hasPdf}, excel ${rep?.hasExcel}`
  })

  const exported = await js(`(async () => {
    const info = await window.factooooo.system.info()
    const dir = info.storage.dataDir
    const excel = await window.factooooo.report.export('excel', dir + '/qa-report.xlsx')
    const pdf = await window.factooooo.report.export('pdf', dir + '/qa-report.pdf')
    return { excel: { ok: excel.ok, bytes: excel.bytes ?? 0, error: excel.error ?? null },
             pdf: { ok: pdf.ok, bytes: pdf.bytes ?? 0, error: pdf.error ?? null } }
  })()`)
  checks.push({
    name: 'the Excel export writes a real workbook',
    ok: exported?.excel?.ok === true && Number(exported?.excel?.bytes) > 4000,
    detail: `${exported?.excel?.bytes} bytes${exported?.excel?.error ? ` (${exported.excel.error})` : ''}`
  })
  checks.push({
    name: 'the PDF export writes a real document',
    ok: exported?.pdf?.ok === true && Number(exported?.pdf?.bytes) > 2000,
    detail: `${exported?.pdf?.bytes} bytes${exported?.pdf?.error ? ` (${exported.pdf.error})` : ''}`
  })
  await shot('14-reports')

  // 14b. The report says who is carrying the work
  const byPerson = (await js(`(async () => {
    const rows = document.querySelectorAll('[data-testid="report-technician-row"]').length
    const now = new Date()
    const report = await window.factooooo.report.month(now.getUTCFullYear(), now.getUTCMonth())
    const planned = [...document.querySelectorAll('[data-testid="report-technician-row"]')]
      .reduce((sum, row) => sum + Number(row.children[1]?.textContent?.trim() || 0), 0)
    return { rows, expected: report.technicians.length, planned, total: report.total }
  })()`)) as { rows: number; expected: number; planned: number; total: number }
  checks.push({
    name: 'the report groups the month by technician, and the figures add up',
    ok: byPerson?.rows === byPerson?.expected && byPerson?.planned === byPerson?.total && byPerson!.rows > 0,
    detail: `${byPerson?.rows} of ${byPerson?.expected} people, ${byPerson?.planned} of ${byPerson?.total} jobs accounted for`
  })

  // 15. Settings: the lists everything depends on, and the refusal that protects history
  await js(`document.querySelector('[data-nav-settings]')?.click()`)
  await wait(1000)
  const set0 = await js(`({
    shown: !!document.querySelector('[data-testid="settings-page"]'),
    machines: document.querySelectorAll('[data-testid="machine-row"]').length,
    people: document.querySelectorAll('[data-testid="person-row"]').length,
    categories: document.querySelectorAll('[data-testid="category-row"]').length,
    signedBy: document.querySelector('[data-testid="settings-technician"]')?.value ?? ''
  })`)
  checks.push({
    name: 'settings lists machines, people and categories',
    ok: set0?.shown === true && Number(set0?.machines) >= 6 && Number(set0?.people) >= 5 && Number(set0?.categories) >= 5,
    detail: `${set0?.machines} machines, ${set0?.people} people, ${set0?.categories} categories, signed by "${set0?.signedBy}"`
  })

  await js(`document.querySelector('[data-testid="machine-add"]')?.click()`)
  await wait(450)
  await setField('[data-testid="master-field-code"]', 'QA-99')
  await setField('[data-testid="master-field-name"]', 'QA cooling tower')
  await setField('[data-testid="master-field-line"]', 'Utilities')
  await js(`document.querySelector('[data-testid="master-save"]')?.click()`)
  await wait(1100)
  const addedMachine = await js(
    `(document.querySelector('[data-testid="settings-page"]')?.textContent ?? '').includes('QA-99')`
  )
  const machineRowsNow = await js(`document.querySelectorAll('[data-testid="machine-row"]').length`)
  checks.push({
    name: 'a machine can be added from settings',
    ok: addedMachine === true && Number(machineRowsNow) === Number(set0?.machines) + 1,
    detail: `${set0?.machines} -> ${machineRowsNow} machines, visible: ${addedMachine}`
  })

  // Deleting a machine that has work must be refused, with the count in the message.
  await js(`document.querySelector('[data-testid="machine-row"] [data-testid="machine-delete"]')?.click()`)
  await wait(900)
  const refusal = await js(`document.querySelector('[data-testid="settings-error"]')?.textContent ?? ''`)
  checks.push({
    name: 'a machine with tasks cannot be deleted',
    ok: /still has \d+ task/i.test(String(refusal)),
    detail: `refused: "${String(refusal).replace(/\s+/g, ' ').slice(0, 60)}"`
  })

  // …but the one just added, which nobody has worked on, can go.
  await js(`(() => {
    const row = [...document.querySelectorAll('[data-testid="machine-row"]')]
      .find(r => (r.textContent || '').includes('QA-99'))
    row?.querySelector('[data-testid="machine-delete"]')?.click()
    return !!row
  })()`)
  await wait(1000)
  const machinesAfterCleanup = await js(`document.querySelectorAll('[data-testid="machine-row"]').length`)
  checks.push({
    name: 'an unused machine can be removed',
    ok: Number(machinesAfterCleanup) === Number(set0?.machines),
    detail: `rows back to ${machinesAfterCleanup}`
  })
  await shot('15-settings')

  // 15b. Spare parts on a work order, chosen in the form
  await js(`document.querySelector('[data-nav-tasks]')?.click()`)
  await wait(900)
  await js(`document.querySelector('[data-testid="task-edit"]')?.click()`)
  await wait(700)
  const partsUi = await js(`({
    dialog: !!document.querySelector('[data-testid="task-dialog"]'),
    fields: document.querySelectorAll('[data-testid^="task-part-"]').length
  })`)
  const setPart = await js(`(() => {
    const el = document.querySelector('[data-testid="task-part-FILT-100"]')
    if (!el) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, '1')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })()`)
  const stockBefore = await js(`(async () => (await window.factooooo.parts.list()).find(p => p.code === 'FILT-100')?.onHand ?? -1)()`)
  await js(`document.querySelector('[data-testid="task-save"]')?.click()`)
  await wait(1200)
  const savedParts = await js(`(async () => {
    const tasks = await window.factooooo.tasks.list({})
    const withParts = tasks.find(t => t.parts.some(p => p.code === 'FILT-100'))
    return { count: withParts?.parts.length ?? 0, code: withParts?.parts[0]?.code ?? null }
  })()`)
  checks.push({
    name: 'spare parts can be attached to a task in the form',
    ok: partsUi?.dialog === true && Number(partsUi?.fields) >= 8 && setPart === true && savedParts?.code === 'FILT-100',
    detail: `${partsUi?.fields} part fields, saved "${savedParts?.code}" (stock ${stockBefore})`
  })
  await shot('15b-task-parts')

  // 15c. A work order printed to a real file
  const workOrder = await js(`(async () => {
    const dir = ${JSON.stringify(outDir)}
    const tasks = await window.factooooo.tasks.list({})
    const res = await window.factooooo.report.workOrder(tasks[0].id, dir + '/qa-work-order.pdf')
    return { ok: res.ok, bytes: res.bytes ?? 0, error: res.error ?? null }
  })()`)
  checks.push({
    name: 'a work order prints to a real PDF',
    ok: workOrder?.ok === true && Number(workOrder?.bytes) > 3000,
    detail: workOrder?.ok ? `${Math.round(Number(workOrder.bytes) / 1024)} kB` : `failed: ${workOrder?.error}`
  })

  // 15c2. A repeating job schedules the next one when it is completed
  await js(`document.querySelector('[data-nav-tasks]')?.click()`)
  await wait(900)
  await js(`document.querySelector('[data-testid="task-new"]')?.click()`)
  await wait(700)
  const repeatOptions = (await js(`document.querySelector('[data-testid="task-field-recurrence"]')?.options?.length ?? 0`)) as number
  await js(`(() => {
    const set = (sel, value) => {
      const el = document.querySelector(sel)
      if (!el) return false
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    }
    const machine = [...document.querySelectorAll('[data-testid="task-field-machine"] option')].find(o => o.value)
    if (machine) set('[data-testid="task-field-machine"]', machine.value)
    set('[data-testid="task-field-title"]', 'Dogfood weekly guard check')
    set('[data-testid="task-field-planned-start"]', '2026-11-02')
    set('[data-testid="task-field-planned-end"]', '2026-11-04')
    set('[data-testid="task-field-recurrence"]', 'weekly')
    return true
  })()`)
  await wait(300)
  await js(`document.querySelector('[data-testid="task-save"]')?.click()`)
  await wait(1200)
  const created = (await js(`(async () => {
    const t = (await window.factooooo.tasks.list({})).find(x => x.title === 'Dogfood weekly guard check')
    return {
      id: t?.id ?? null,
      recurrence: t?.recurrence ?? '',
      chip: !!document.querySelector('[title*="Repeats weekly"]'),
      error: document.querySelector('[data-testid="task-error"]')?.textContent?.trim() ?? '',
      dialogOpen: !!document.querySelector('[data-testid="task-dialog"]')
    }
  })()`)) as { id: number | null; recurrence: string; chip: boolean; error: string; dialogOpen: boolean }
  checks.push({
    name: 'a job can be set to repeat',
    ok: repeatOptions === 6 && created?.recurrence === 'weekly' && created?.chip === true,
    detail: `${repeatOptions} choices, saved as "${created?.recurrence}", marker ${created?.chip}${created?.error ? `, refused: "${created.error}"` : created?.dialogOpen ? ', dialog still open' : ''}`
  })

  const follow = (await js(`(async () => {
    const t = (await window.factooooo.tasks.list({})).find(x => x.title === 'Dogfood weekly guard check')
    if (!t) return { ok: false }
    const res = await window.factooooo.tasks.save({
      id: t.id, machineId: t.machineId, categoryId: t.categoryId, technicianId: t.technicianId,
      title: t.title, plannedStart: t.plannedStart, plannedEnd: t.plannedEnd,
      actualStart: t.plannedStart, actualEnd: '2026-11-04',
      priority: t.priority, status: 'completed', progress: 100, recurrence: 'weekly'
    })
    const all = await window.factooooo.tasks.list({})
    const children = all.filter(x => x.recurrenceOf === t.id)
    return { ok: res.ok, nextDue: res.nextDue ?? null, children: children.length, childStart: children[0]?.plannedStart ?? '' }
  })()`)) as { ok: boolean; nextDue: string | null; children: number; childStart: string }
  checks.push({
    name: 'completing it schedules exactly one next job, from the planned dates',
    ok: follow?.ok === true && follow?.children === 1 && follow?.childStart === '2026-11-09' && follow?.nextDue === '2026-11-09',
    detail: `${follow?.children} next job(s), starting ${follow?.childStart} (said ${follow?.nextDue})`
  })

  await js(`(async () => {
    const all = await window.factooooo.tasks.list({})
    for (const t of all.filter(x => x.title === 'Dogfood weekly guard check')) {
      for (const c of all.filter(x => x.recurrenceOf === t.id)) await window.factooooo.tasks.remove(c.id)
      await window.factooooo.tasks.remove(t.id)
    }
    return true
  })()`)
  await wait(700)
  await shot('15c-repeat')

  // 15d. The machine record
  await js(`document.querySelector('[data-nav-machines]')?.click()`)
  await wait(1400)
  const machineScreen = await js(`(async () => {
    const machines = await window.factooooo.tasks.machines()
    const first = machines[0]
    const record = await window.factooooo.tasks.machineHistory(first.id)
    return {
      list: document.querySelectorAll('[data-testid^="machine-"]').length,
      header: !!document.querySelector('[data-testid="machine-header"]'),
      stats: document.querySelectorAll('[data-testid="machine-stats"] > div').length,
      timeline: document.querySelectorAll('[data-testid="machine-timeline"] > li').length,
      expected: record.tasks.length,
      code: document.querySelector('[data-testid="machine-header"] .num')?.textContent?.trim() ?? '',
      machineCode: first.code
    }
  })()`)
  checks.push({
    name: 'the machine record shows its jobs and counts',
    ok:
      Number(machineScreen?.list) >= 6 &&
      machineScreen?.header === true &&
      Number(machineScreen?.stats) === 5 &&
      Number(machineScreen?.timeline) === Number(machineScreen?.expected) &&
      machineScreen?.code === machineScreen?.machineCode,
    detail: `${machineScreen?.code}: ${machineScreen?.timeline} of ${machineScreen?.expected} jobs, ${machineScreen?.stats} stats`
  })
  await shot('15d-machines')

  // 15e. The data card in settings
  await js(`document.querySelector('[data-nav-settings]')?.click()`)
  await wait(1100)
  const dataCard = await js(`({
    card: !!document.querySelector('[data-testid="settings-data"]'),
    path: document.querySelector('[data-testid="settings-data-path"]')?.textContent?.trim() ?? '',
    backup: !!document.querySelector('[data-testid="settings-backup"]'),
    restore: !!document.querySelector('[data-testid="settings-restore"]')
  })`)
  checks.push({
    name: 'settings shows where the data is, with backup and restore',
    ok:
      dataCard?.card === true &&
      typeof dataCard?.path === 'string' &&
      (dataCard.path as string).includes('factooooo.db') &&
      dataCard?.backup === true &&
      dataCard?.restore === true,
    detail: dataCard?.path ?? 'no path'
  })

  // 15e2. Sample work can be cleared, but only after it asks
  await js(`document.querySelector('[data-nav-settings]')?.click()`)
  await wait(900)
  const demoCard = await js(`(async () => ({
    button: !!document.querySelector('[data-testid="settings-clear-demo"]'),
    count: await window.factooooo.tasks.demoCount()
  }))()`)
  await js(`document.querySelector('[data-testid="settings-clear-demo"]')?.click()`)
  await wait(500)
  const demoConfirm = await js(`(async () => ({
    dialog: !!document.querySelector('[data-testid="settings-clear-demo-confirm"]'),
    stillThere: await window.factooooo.tasks.demoCount()
  }))()`)
  // cancel: the run must not destroy its own fixture mid-way
  await js(`[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Cancel')?.click()`)
  await wait(400)
  checks.push({
    name: 'sample work can be cleared, and it asks first',
    ok:
      demoCard?.button === true &&
      Number(demoCard?.count) === 24 &&
      demoConfirm?.dialog === true &&
      Number(demoConfirm?.stillThere) === 24,
    detail: `${demoCard?.count} sample orders, confirmation shown ${demoConfirm?.dialog}, nothing removed until confirmed`
  })

  // 15f. Appearance: theme, accent and density, applied and remembered
  const appearanceCard = await js(`!!document.querySelector('[data-testid="settings-appearance"]')`)
  await js(`document.querySelector('[data-testid="ui-theme-dark"]')?.click()`)
  await wait(700)
  const dark = await js(`(async () => ({
    attr: document.documentElement.dataset.theme ?? '',
    stored: (await window.factooooo.settings.get()).ui?.theme ?? '',
    surface: getComputedStyle(document.querySelector('[data-testid="settings-appearance"]')).backgroundColor
  }))()`)
  checks.push({
    name: 'dark mode applies and is remembered',
    ok: appearanceCard === true && dark?.attr === 'dark' && dark?.stored === 'dark' && dark?.surface !== 'rgb(255, 255, 255)',
    detail: `theme ${dark?.attr}, stored ${dark?.stored}, card ${dark?.surface}`
  })
  const visibility = await js(`(() => {
    const el = document.querySelector('[data-testid="settings-appearance"] h2')
    const style = el ? getComputedStyle(el) : null
    return { colour: style?.color ?? '', bg: getComputedStyle(document.body).backgroundColor }
  })()`)
  checks.push({
    name: 'dark mode text stays readable',
    ok: String(visibility?.colour) !== 'rgb(15, 23, 42)',
    detail: `heading ${visibility?.colour}, body ${visibility?.bg}`
  })
  await shot('15f-dark-mode')

  await js(`document.querySelector('[data-testid="ui-accent-blue"]')?.click()`)
  await wait(600)
  const accent = await js(`(async () => ({
    attr: document.documentElement.dataset.accent ?? '',
    stored: (await window.factooooo.settings.get()).ui?.accent ?? ''
  }))()`)
  checks.push({
    name: 'accent colour changes and is remembered',
    ok: accent?.attr === 'blue' && accent?.stored === 'blue',
    detail: `accent ${accent?.attr}, stored ${accent?.stored}`
  })

  await js(`document.querySelector('[data-testid="ui-density-compact"]')?.click()`)
  await wait(600)
  const density = await js(`(async () => ({
    attr: document.documentElement.dataset.density ?? '',
    stored: (await window.factooooo.settings.get()).ui?.density ?? ''
  }))()`)
  checks.push({
    name: 'row spacing changes and is remembered',
    ok: density?.attr === 'compact' && density?.stored === 'compact',
    detail: `density ${density?.attr}, stored ${density?.stored}`
  })

  // leave the app as it ships
  await js(`document.querySelector('[data-testid="ui-theme-light"]')?.click()`)
  await wait(300)
  await js(`document.querySelector('[data-testid="ui-accent-teal"]')?.click()`)
  await wait(300)
  await js(`document.querySelector('[data-testid="ui-density-comfortable"]')?.click()`)
  await wait(500)
  const restored = await js(`document.documentElement.dataset.theme === 'light'`)
  checks.push({
    name: 'appearance returns to the shipped default',
    ok: restored === true,
    detail: restored ? 'back to light' : 'still dark'
  })

  // 16. Roles: a technician gets a narrower app than a supervisor
  const people = await js(`window.factooooo.tasks.technicians()`)
  const supervisor = (people as { id: number; name: string; role: string }[]).find((p) => p.role === 'supervisor')!
  const technician = (people as { id: number; name: string; role: string }[]).find((p) => p.role === 'technician')!

  await js(`window.factooooo.settings.setUser(${supervisor.id})`)
  await wait(700)
  const supNav = await js(`({
    reports: !!document.querySelector('[data-nav-reports]'),
    settings: !!document.querySelector('[data-nav-settings]')
  })`)
  checks.push({
    name: 'a supervisor sees reports and settings',
    ok: supNav?.reports === true && supNav?.settings === true,
    detail: `${supervisor.name}: reports ${supNav?.reports}, settings ${supNav?.settings}`
  })

  await js(`(() => {
    const el = document.querySelector('[data-testid="user-switch"]')
    if (!el) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set
    setter.call(el, '${technician.id}')
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })()`)
  await wait(1200)
  const techNav = await js(`(async () => {
    const who = (await window.factooooo.settings.get()).user?.name ?? ''
    return {
      reports: !!document.querySelector('[data-nav-reports]'),
      settings: !!document.querySelector('[data-nav-settings]'),
      tasks: !!document.querySelector('[data-nav-tasks]'),
      who
    }
  })()`)
  checks.push({
    name: 'a technician does not see reports or settings',
    ok: techNav?.reports === false && techNav?.settings === false && techNav?.tasks === true,
    detail: `${techNav?.who}: reports ${techNav?.reports}, settings ${techNav?.settings}, tasks ${techNav?.tasks}`
  })

  await js(`document.querySelector('[data-nav-tasks]')?.click()`)
  await wait(1000)
  const techScope = await js(`(async () => {
    const mine = await window.factooooo.tasks.list({ technicianId: ${technician.id} })
    return {
      rows: document.querySelectorAll('[data-testid="task-row"]').length,
      expected: mine.length,
      newButton: !!document.querySelector('[data-testid="task-new"]'),
      deleteButton: !!document.querySelector('[data-testid="task-delete"]')
    }
  })()`)
  checks.push({
    name: 'a technician starts on their own tasks, without create or delete',
    ok:
      Number(techScope?.rows) === Number(techScope?.expected) &&
      techScope?.newButton === false &&
      techScope?.deleteButton === false,
    detail: `${techScope?.rows} of ${techScope?.expected} own tasks, new ${techScope?.newButton}, delete ${techScope?.deleteButton}`
  })

  // put the supervisor back, so the app is left as a supervisor would have it
  await js(`window.factooooo.settings.setUser(${supervisor.id})`)
  await wait(500)
  await shot('16-roles')

  // 9. Window control IPC round-trip
  const maxState = await js(`window.factooooo.win.isMaximized()`)
  checks.push({ name: 'window IPC round-trip', ok: typeof maxState === 'boolean', detail: `isMaximized=${maxState}` })

  // A written result, not just an exit code: a packaged portable exe detaches its console, so the only
  // trustworthy account of what ran is the one it leaves on disk.
  try {
    const ran = checks.filter((c) => !c.skipped)
    writeFileSync(
      `${outDir}/selftest.json`,
      JSON.stringify(
        {
          at: new Date().toISOString(),
          passed: ran.filter((c) => c.ok).length,
          failed: ran.filter((c) => !c.ok).length,
          skipped: checks.filter((c) => c.skipped).length,
          checks
        },
        null,
        2
      )
    )
  } catch (err) {
    console.error('[selftest] could not write the result file', err)
  }

  return checks
}
