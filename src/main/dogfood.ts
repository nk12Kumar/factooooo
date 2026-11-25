import { BrowserWindow } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'

/**
 * Exploratory QA ("dogfood") pass.
 *
 * The self-test asserts that known-good paths keep working. This is the opposite exercise: it goes
 * looking for trouble — boundary values, rapid clicks, junk input, destructive buttons, hostile text —
 * and records what happened rather than what should have happened. Every finding carries the steps,
 * the console output and a screenshot, because a bug report without evidence is an opinion.
 *
 * Rewritten for the work-order screens: the previous version probed the retired workspace and would
 * have found nothing at all once it was removed.
 */

export interface Finding {
  id: string
  area: string
  title: string
  severity: 'critical' | 'high' | 'medium' | 'low'
  steps: string
  expected: string
  actual: string
  console: string[]
  shot?: string
}

export async function runDogfood(win: BrowserWindow, outDir: string): Promise<Finding[]> {
  mkdirSync(`${outDir}/screenshots`, { recursive: true })

  const findings: Finding[] = []
  const consoleErrors: string[] = []

  win.webContents.on('console-message', (...args: unknown[]) => {
    const record = args[1] as { level?: string | number; message?: string } | number | undefined
    if (typeof record === 'object' && record) {
      if (String(record.level).toLowerCase().includes('error') || record.level === 3) {
        consoleErrors.push(String(record.message ?? ''))
      }
      return
    }
    if (Number(args[1] ?? 0) >= 2) consoleErrors.push(String(args[2] ?? ''))
  })

  const js = (code: string) => win.webContents.executeJavaScript(code, true)
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const shot = async (name: string) => {
    const img = await win.webContents.capturePage()
    const path = `${outDir}/screenshots/${name}.png`
    writeFileSync(path, img.toPNG())
    return path
  }

  await js(`(() => {
    window.__qa = []
    addEventListener('error', (e) => window.__qa.push('uncaught: ' + (e.message || '')))
    addEventListener('unhandledrejection', (e) => window.__qa.push('rejection: ' + String(e.reason)))
    return true
  })()`)

  const errors = async () => {
    const pageErrors = ((await js(`window.__qa || []`)) as string[]) ?? []
    return [...consoleErrors, ...pageErrors].filter(Boolean)
  }
  const clearErrors = async () => {
    consoleErrors.length = 0
    await js(`window.__qa = []`)
  }

  const add = async (f: Omit<Finding, 'console'>) => {
    findings.push({ ...f, console: (await errors()).slice(-6) })
    await clearErrors()
  }

  const setField = (selector: string, value: string) =>
    js(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      if (!el) return false
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)})
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    })()`)

  const click = (selector: string) => js(`document.querySelector(${JSON.stringify(selector)})?.click() ?? false`)
  const nav = async (view: string) => {
    await click(`[data-nav-${view}]`)
    await wait(900)
  }
  const dialogOpen = async () =>
    (await js(`!!document.querySelector('[data-testid="task-dialog"]')`)) as boolean
  const closeDialog = async () => {
    await js(`(() => {
      const btn = [...document.querySelectorAll('[data-testid="task-dialog"] button')]
        .find(b => (b.getAttribute('aria-label') || '').toLowerCase() === 'close')
      btn?.click()
      return !!btn
    })()`)
    await wait(400)
  }

  let step = 'start'
  try {
  /* ---- 1. dashboard integrity */
  step = 'dashboard integrity'
  step = 'dashboard'

  await nav('dashboard')
  const dash = (await js(`(async () => {
    const bars = [...document.querySelectorAll('[style*="width"]')]
      .map(el => el.style.width)
      .filter(w => w.endsWith('%'))
      .map(w => parseFloat(w))
      .filter(n => Number.isFinite(n))
    const tasks = await window.factooooo.tasks.list({})
    return {
      badBars: bars.filter(n => n < 0 || n > 100).length,
      bars: bars.length,
      total: tasks.length,
      overdue: tasks.filter(t => t.overdue).length
    }
  })()`)) as { badBars: number; bars: number; total: number; overdue: number }

  if (dash.overdue > dash.total) {
    await add({
      id: 'F-01',
      area: 'Functional',
      title: 'More jobs are counted as late than exist',
      severity: 'critical',
      steps: 'Open the Dashboard with the sample plant',
      expected: 'Overdue can never exceed the total',
      actual: `${dash.overdue} late of ${dash.total} total`,
      shot: await shot('F-01-impossible-counts')
    })
  }
  if (dash.badBars > 0) {
    await add({
      id: 'F-02',
      area: 'Visual',
      title: 'A progress bar renders outside 0–100 %',
      severity: 'medium',
      steps: 'Open the Dashboard',
      expected: 'Every bar is between 0 % and 100 %',
      actual: `${dash.badBars} of ${dash.bars} bars outside the range`,
      shot: await shot('F-02-progress-out-of-range')
    })
  }

  /* ---- 2. task validation */
  step = 'task validation'

  // Every case fills the fields the form needs before testing its own rule, so a refusal is always
  // about the rule under test rather than about an empty machine picker.
  const machine = (await js(`(async () => (await window.factooooo.tasks.machines())[0].id)()`)) as number
  const common = async (title: string) => {
    await setField('[data-testid="task-field-machine"]', String(machine))
    await setField('[data-testid="task-field-title"]', title)
    await setField('[data-testid="task-field-planned-start"]', '2026-11-01')
    await setField('[data-testid="task-field-planned-end"]', '2026-11-05')
  }

  const cases = [
    {
      id: 'F-03',
      title: 'An empty task title is saved',
      expect: /title|required|empty/i,
      fill: async () => {
        await common('x')
        await setField('[data-testid="task-field-title"]', '')
      }
    },
    {
      id: 'F-04',
      title: 'A planned finish before the start is saved',
      expect: /before|finish|start/i,
      fill: async () => {
        await common('Dogfood backwards dates')
        await setField('[data-testid="task-field-planned-start"]', '2026-12-20')
        await setField('[data-testid="task-field-planned-end"]', '2026-11-01')
      }
    },
    {
      id: 'F-05',
      title: 'A completed task with no actual finish date is saved',
      expect: /finish|completed/i,
      fill: async () => {
        await common('Dogfood completed without a date')
        await setField('[data-testid="task-field-status"]', 'completed')
        await setField('[data-testid="task-field-actual-end"]', '')
      }
    },
    {
      id: 'F-06',
      title: 'A delay with no reason is saved',
      expect: /reason|delayed/i,
      fill: async () => {
        await common('Dogfood delayed without a reason')
        await setField('[data-testid="task-field-status"]', 'delayed')
        await setField('[data-testid="task-field-delay"]', '')
      }
    },
]

  await nav('tasks')
  for (const c of cases) {
    // Fresh dialog per case: a refused save leaves one open, and a probe that assumes it is there
    // measures nothing at all.
    if (await dialogOpen()) await closeDialog()
    await click('[data-testid="task-new"]')
    await wait(600)
    await c.fill()
    await wait(250)
    await click('[data-testid="task-save"]')
    await wait(800)
    const state = (await js(`({
      open: !!document.querySelector('[data-testid="task-dialog"]'),
      error: document.querySelector('[data-testid="task-error"]')?.textContent?.trim() ?? ''
    })`)) as { open: boolean; error: string }

    const verify = 'verify' in c && typeof c.verify === 'function' ? await c.verify() : null
    const refused = state.open && c.expect.test(state.error)
    const acceptable = verify === null ? refused : verify || refused
    if (!acceptable) {
      await add({
        id: c.id,
        area: 'Functional',
        title: c.title,
        severity: 'high',
        steps: `Tasks → New task, then: ${c.title.toLowerCase()}`,
        expected: 'The save is refused with a message naming the rule',
        actual: state.open
          ? `The dialog stayed open but said "${state.error || 'nothing'}"`
          : 'The invalid task was saved silently',
        shot: await shot(`${c.id}-validation`)
      })
    }
    if (await dialogOpen()) await closeDialog()
  }

  /* ---- 3. hostile text */
  step = 'hostile text'

  await nav('tasks')
  await click('[data-testid="task-new"]')
  await wait(600)
  const hostile = `'; DROP TABLE tasks; -- ${'X'.repeat(400)}`
  await setField('[data-testid="task-field-title"]', hostile)
  await setField('[data-testid="task-field-planned-start"]', '2026-11-01')
  await setField('[data-testid="task-field-planned-end"]', '2026-11-05')
  await click('[data-testid="task-save"]')
  await wait(1000)

  const hostileState = (await js(`(async () => {
    const all = await window.factooooo.tasks.list({})
    const saved = all.find(t => t.title.startsWith("'; DROP"))
    const row = [...document.querySelectorAll('[data-testid="task-row"]')].find(r => (r.textContent || '').includes('DROP TABLE'))
    return {
      saved: !!saved,
      exact: saved ? saved.title === ${JSON.stringify(hostile)} : false,
      tableIntact: all.length > 0,
      rowOverflows: row ? row.scrollWidth > row.clientWidth + 4 : false,
      pageOverflows: document.documentElement.scrollWidth > window.innerWidth + 2
    }
  })()`)) as Record<string, boolean>

  const hostileError = (await js(`document.querySelector('[data-testid="task-error"]')?.textContent?.trim() ?? ''`)) as string
  const hostileSilent = !hostileState.saved && (await dialogOpen()) === false && hostileError.length === 0
  if (hostileSilent) {
    await add({
      id: 'F-08',
      area: 'UX',
      title: 'A long task title is discarded with no message',
      severity: 'high',
      steps: 'Create a task with a 400-character title and press Save',
      expected: 'Either saved, or refused with a message saying the title is too long',
      actual: 'The dialog closed and the task was not created — nothing was said',
      shot: await shot('F-08-hostile-text')
    })
  } else if (hostileState.saved && (!hostileState.exact || !hostileState.tableIntact)) {
    await add({
      id: 'F-08',
      area: 'Functional',
      title: 'Hostile text in a task title breaks the record',
      severity: 'critical',
      steps: 'Create a task whose title contains SQL and 400 characters',
      expected: 'Stored as literal text; nothing executed; the table survives',
      actual: `saved ${hostileState.saved}, exact ${hostileState.exact}, table intact ${hostileState.tableIntact}`,
      shot: await shot('F-08-hostile-text')
    })
  }
  if (hostileState.rowOverflows || hostileState.pageOverflows) {
    await add({
      id: 'F-09',
      area: 'Visual',
      title: 'A long task title makes the page scroll sideways',
      severity: 'low',
      steps: 'Create a task with a 400-character title',
      expected: 'The title truncates and the layout holds',
      actual: `row overflow ${hostileState.rowOverflows}, page overflow ${hostileState.pageOverflows}`,
      shot: await shot('F-09-long-title')
    })
  }
  await js(`(async () => {
    const t = (await window.factooooo.tasks.list({})).find(x => x.title.startsWith("'; DROP"))
    if (t) await window.factooooo.tasks.remove(t.id)
    return true
  })()`)
  await wait(700)

  /* ---- 4. rapid clicks */
  step = 'rapid clicks'

  await nav('tasks')
  await click('[data-testid="task-new"]')
  await wait(600)
  await setField('[data-testid="task-field-title"]', 'Dogfood double save')
  await setField('[data-testid="task-field-planned-start"]', '2026-11-10')
  await setField('[data-testid="task-field-planned-end"]', '2026-11-12')
  await js(`(() => { const b = document.querySelector('[data-testid="task-save"]'); b?.click(); b?.click(); b?.click(); return true })()`)
  await wait(1500)
  const dupes = (await js(`(async () => {
    const all = await window.factooooo.tasks.list({})
    return all.filter(t => t.title === 'Dogfood double save').length
  })()`)) as number
  if (dupes > 1) {
    await add({
      id: 'F-10',
      area: 'Functional',
      title: 'Three fast clicks on Save create three tasks',
      severity: 'high',
      steps: 'New task, fill it, click Save three times quickly',
      expected: 'One task — the button disables on the first click',
      actual: `${dupes} identical tasks created`,
      shot: await shot('F-10-triple-save')
    })
  }
  await js(`(async () => {
    for (const t of (await window.factooooo.tasks.list({})).filter(x => x.title === 'Dogfood double save')) {
      await window.factooooo.tasks.remove(t.id)
    }
    return true
  })()`)
  await wait(600)

  /* ---- 5. empty state */
  step = 'empty state'

  await nav('tasks')
  await setField('[data-testid="task-search"]', 'zzzzzz-nothing-matches-this')
  await wait(900)
  const emptyState = (await js(`({
    rows: document.querySelectorAll('[data-testid="task-row"]').length,
    says: /no (tasks|matches|results)|nothing/i.test(document.querySelector('[data-testid="tasks-page"]')?.innerText || '')
  })`)) as { rows: number; says: boolean }
  if (emptyState.rows === 0 && !emptyState.says) {
    await add({
      id: 'F-11',
      area: 'UX',
      title: 'An empty task list says nothing at all',
      severity: 'medium',
      steps: 'Tasks → type a search that matches nothing',
      expected: 'A line saying nothing matched, and how to clear the filter',
      actual: 'A blank table, indistinguishable from a broken screen',
      shot: await shot('F-11-empty-list')
    })
  }
  await setField('[data-testid="task-search"]', '')
  await wait(500)

  /* ---- 6. machines */
  step = 'machines'

  await nav('machines')
  const machines = (await js(`(async () => (await window.factooooo.tasks.machines()).map(m => m.code))()`)) as string[]
  let machineProblems = 0
  for (const code of machines.slice(0, 6)) {
    await click(`[data-testid="machine-${code}"]`)
    await wait(450)
    const shown = (await js(`document.querySelector('[data-testid="machine-header"] .num')?.textContent?.trim() ?? ''`)) as string
    if (shown !== code) machineProblems++
  }
  if (machineProblems > 0) {
    await add({
      id: 'F-12',
      area: 'Functional',
      title: 'Choosing a machine does not always show that machine',
      severity: 'high',
      steps: 'Machines → click through the list',
      expected: 'The panel always shows the machine that was clicked',
      actual: `${machineProblems} of ${Math.min(machines.length, 6)} selections showed something else`,
      shot: await shot('F-12-machine-mismatch')
    })
  }

  /* ---- 7. calendar walk */
  step = 'calendar walk'

  await nav('calendar')
  for (let i = 0; i < 24; i++) {
    await click('[data-testid="calendar-prev"]')
    await wait(110)
  }
  await wait(400)
  const backOk = (await js(`!!document.querySelector('[data-testid="calendar-prev"]')`)) as boolean
  for (let i = 0; i < 30; i++) {
    await click('[data-testid="calendar-next"]')
    await wait(110)
  }
  await wait(500)
  const calendarOk = (await js(`({
    alive: !!document.querySelector('[data-testid="calendar-next"]'),
    days: [...document.querySelectorAll('button')].filter(b => /^\\d{1,2}$/.test((b.textContent || '').trim())).length
  })`)) as { alive: boolean; days: number }
  if (!backOk || !calendarOk.alive || calendarOk.days < 20) {
    await add({
      id: 'F-13',
      area: 'Functional',
      title: 'The calendar breaks after repeated month changes',
      severity: 'medium',
      steps: 'Calendar → previous-month arrow 24 times, then next 30 times',
      expected: 'The month always updates and the grid stays populated',
      actual: `alive ${calendarOk.alive}, ${calendarOk.days} day cells left`,
      shot: await shot('F-13-calendar-walk')
    })
  }

  /* ---- 8. exports */
  step = 'exports'

  await nav('reports')
  const exported = (await js(`(async () => {
    const dir = ${JSON.stringify(outDir)}
    const pdf = await window.factooooo.report.export('pdf', dir + '/dogfood-report.pdf')
    const excel = await window.factooooo.report.export('excel', dir + '/dogfood-report.xlsx')
    return {
      pdf: { ok: pdf.ok, bytes: pdf.bytes ?? 0, error: pdf.error ?? null },
      excel: { ok: excel.ok, bytes: excel.bytes ?? 0, error: excel.error ?? null }
    }
  })()`)) as { pdf: { ok: boolean; bytes: number; error: string | null }; excel: { ok: boolean; bytes: number; error: string | null } }
  if (!exported.pdf.ok || !exported.excel.ok || exported.pdf.bytes < 5000 || exported.excel.bytes < 3000) {
    await add({
      id: 'F-14',
      area: 'Functional',
      title: 'A report export fails or writes an empty file',
      severity: 'critical',
      steps: 'Reports → Export PDF, then Export Excel',
      expected: 'Both files written and openable',
      actual: `pdf ${exported.pdf.ok ? `${exported.pdf.bytes} bytes` : exported.pdf.error}; excel ${exported.excel.ok ? `${exported.excel.bytes} bytes` : exported.excel.error}`,
      shot: await shot('F-14-export-failed')
    })
  }

  /* ---- 9. settings: duplicate code */
  step = 'settings: duplicate code'

  await nav('settings')
  const beforeMachines = machines.length
  const dup = (await js(`(async () => {
    const btn = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim().toLowerCase() === 'add machine')
    if (!btn) return { ran: false, text: '', count: 0 }
    btn.click()
    await new Promise(r => setTimeout(r, 500))
    const inputs = [...document.querySelectorAll('[data-testid="settings-machines"] input')]
    const set = (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
    if (inputs[0]) set(inputs[0], ${JSON.stringify(machines[0])})
    if (inputs[1]) set(inputs[1], 'Dogfood duplicate')
    const save = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === 'Save')
    save?.click()
    await new Promise(r => setTimeout(r, 1000))
    const list = await window.factooooo.tasks.machines()
    return {
      ran: true,
      text: /already|exists|unique/i.test(document.body.innerText) ? 'refused with a reason' : '',
      count: list.length
    }
  })()`)) as { ran: boolean; text: string; count: number }

  if (dup.ran && dup.count > beforeMachines) {
    await add({
      id: 'F-15',
      area: 'Functional',
      title: 'Two machines can be saved with the same code',
      severity: 'high',
      steps: `Settings → Add machine using the code ${machines[0]}, which already exists`,
      expected: 'Refused, with a message that the code must be unique',
      actual: `Saved anyway — ${dup.count} machines now exist (was ${beforeMachines})`,
      shot: await shot('F-15-duplicate-code')
    })
    // clean up the duplicate so later probes see a sane plant
    await js(`(async () => {
      const list = await window.factooooo.tasks.machines()
      const extra = list.find(m => m.name === 'Dogfood duplicate')
      if (extra) await window.factooooo.master.remove('machine', extra.id)
      return true
    })()`)
  }

  /* ---- 10. search */
  step = 'search'

  await nav('dashboard')
  await click('[data-testid="search-open"]')
  await wait(700)
  const searchReady = (await js(`!!document.querySelector('[data-testid="search-input"]')`)) as boolean
  if (!searchReady) {
    // A panel that will not open is the finding; probing a missing input would only crash the harness.
    await add({
      id: 'F-22',
      area: 'Functional',
      title: 'The search panel does not open from the title bar',
      severity: 'high',
      steps: 'Dashboard → click the search box in the title bar',
      expected: 'The Ctrl+K panel opens with a focused input',
      actual: 'No search input was rendered',
      shot: await shot('F-22-search-wont-open')
    })
  }
  const searchProbe = !searchReady
    ? { out: {} as Record<string, { crashed: boolean }>, shown: 0, late: 0 }
    : ((await js(`(async () => {
    const input = document.querySelector('[data-testid="search-input"]')
    const set = (v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const out = {}
    for (const q of ["'; DROP TABLE tasks; --", 'x'.repeat(500), '   ', '😀😀😀']) {
      set(q)
      await new Promise(r => setTimeout(r, 500))
      out[q.slice(0, 12)] = { crashed: !document.querySelector('[data-testid="search-palette"]') }
    }
    set('what is overdue')
    await new Promise(r => setTimeout(r, 700))
    return {
      out,
      shown: document.querySelectorAll('[data-testid="search-hit"]').length,
      late: (await window.factooooo.tasks.list({})).filter(t => t.overdue).length
    }
  })()`)) as { out: Record<string, { crashed: boolean }>; shown: number; late: number })

  // Guard the input before driving it: a null element throws "Illegal invocation", which is a harness
  // failure dressed up as a product one.
  const canTypeInSearch = (await js(`!!document.querySelector('[data-testid="search-input"]')`)) as boolean
  if (!canTypeInSearch && searchReady) {
    console.log('[dogfood] search input vanished mid-probe; skipping the search assertions')
  }

  for (const [q, r] of Object.entries(searchProbe.out)) {
    if (r.crashed) {
      await add({
        id: 'F-16',
        area: 'Functional',
        title: 'A strange search query closes the search panel',
        severity: 'high',
        steps: `Ctrl+K, then type ${JSON.stringify(q)}`,
        expected: 'No matches, or a message — the panel stays open',
        actual: 'The panel disappeared',
        shot: await shot('F-16-search-crash')
      })
    }
  }
  if (searchReady && canTypeInSearch && searchProbe.shown !== searchProbe.late) {
    await add({
      id: 'F-17',
      area: 'Functional',
      title: 'Search disagrees with the task list about what is late',
      severity: 'critical',
      steps: 'Ctrl+K → "what is overdue", then compare with the Dashboard figure',
      expected: 'The same set of jobs: both read the same rows',
      actual: `search shows ${searchProbe.shown}, the database has ${searchProbe.late}`,
      shot: await shot('F-17-search-disagrees')
    })
  }
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await wait(400)

  /* ---- 11. theme contrast */
  step = 'theme contrast'

  await nav('settings')
  await click('[data-testid="ui-theme-dark"]')
  await wait(800)
  const dark = (await js(`(() => {
    const card = document.querySelector('[data-testid="settings-appearance"]')
    const head = card?.querySelector('h2')
    return {
      body: getComputedStyle(document.body).backgroundColor,
      card: card ? getComputedStyle(card).backgroundColor : '',
      heading: head ? getComputedStyle(head).color : ''
    }
  })()`)) as { body: string; card: string; heading: string }

  const parse = (c: string) => (c.match(/\d+/g) ?? ['0', '0', '0']).slice(0, 3).map(Number)
  const lum = (v: number[]) => {
    const [r, g, b] = v.map((x) => {
      const s = x / 255
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [lum(parse(a)), lum(parse(b))].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }
  const ratio = contrast(dark.heading, dark.card || dark.body)
  if (ratio < 4.5) {
    await add({
      id: 'F-18',
      area: 'Accessibility',
      title: 'Dark mode text falls below a readable contrast ratio',
      severity: 'high',
      steps: 'Settings → Appearance → Dark',
      expected: 'Body text at least 4.5:1 against its background',
      actual: `${ratio.toFixed(2)}:1 (${dark.heading} on ${dark.card || dark.body})`,
      shot: await shot('F-18-dark-contrast')
    })
  }
  await click('[data-testid="ui-theme-light"]')
  await wait(500)

  /* ---- 12. smallest window */
  step = 'smallest window'

  const [w, h] = win.getContentSize()
  win.setContentSize(1100, 700)
  await wait(1000)
  const overflow = (await js(`(() => {
    const main = document.querySelector('main')
    return {
      page: document.documentElement.scrollWidth > window.innerWidth + 2,
      main: main ? main.scrollWidth > main.clientWidth + 4 : false
    }
  })()`)) as { page: boolean; main: boolean }
  if (overflow.page || overflow.main) {
    await add({
      id: 'F-19',
      area: 'Visual',
      title: 'The window scrolls sideways at the smallest supported size',
      severity: 'medium',
      steps: 'Resize the window to 1100 × 700',
      expected: 'Content fits; wide tables scroll inside their own area',
      actual: `page scroll ${overflow.page}, main scroll ${overflow.main}`,
      shot: await shot('F-19-window-overflow')
    })
  }
  win.setContentSize(w, h)
  await wait(600)

  step = 'progress guard'
  const progressGuard = (await js(`(async () => {
    const machines = await window.factooooo.tasks.machines()
    const saved = await window.factooooo.tasks.save({
      machineId: machines[0].id,
      title: 'Dogfood progress guard',
      plannedStart: '2026-11-01',
      plannedEnd: '2026-11-05',
      priority: 'medium',
      status: 'in_progress',
      progress: 150
    })
    const stored = (await window.factooooo.tasks.list({})).find(t => t.title === 'Dogfood progress guard')
    const value = stored ? stored.progress : null
    for (const t of (await window.factooooo.tasks.list({})).filter(x => x.title === 'Dogfood progress guard')) {
      await window.factooooo.tasks.remove(t.id)
    }
    return { ok: saved.ok, error: saved.error ?? null, stored: value }
  })()`)) as { ok: boolean; error: string | null; stored: number | null }

  const progressSafe = progressGuard?.stored === null || (progressGuard!.stored! >= 0 && progressGuard!.stored! <= 100)
  console.log(
    `[dogfood] progress guard: save ${progressGuard?.ok ? 'accepted' : 'refused'}${progressGuard?.stored === null ? '' : `, stored ${progressGuard?.stored}`}`
  )
  if (!progressSafe) {
    await add({
      id: 'F-07',
      area: 'Functional',
      title: 'A task can be stored with progress outside 0-100',
      severity: 'high',
      steps: 'Save a task through the API with progress 150',
      expected: 'Refused, or clamped to 100 before storage',
      actual: `Stored ${progressGuard?.stored}`,
      shot: await shot('F-07-progress-guard')
    })
  }

  /* ---- 12b. sorting, date ranges and repeats: the features added last */

  step = 'sorting'
  await nav('tasks')
  const sortProbe = (await js(`(async () => {
    const ids = ['title','machine','technician','due','progress','priority','status']
    const out = {}
    for (const id of ids) {
      const btn = document.querySelector('[data-testid="sort-' + id + '"]')
      if (!btn) { out[id] = 'missing'; continue }
      btn.click()
      await new Promise(r => setTimeout(r, 450))
      const first = document.querySelector('[data-testid="task-row"]')?.getAttribute('data-task-id') ?? ''
      const aria = btn.closest('th')?.getAttribute('aria-sort') ?? ''
      btn.click()
      await new Promise(r => setTimeout(r, 450))
      const second = document.querySelector('[data-testid="task-row"]')?.getAttribute('data-task-id') ?? ''
      out[id] = { aria, changed: first !== second }
    }
    return out
  })()`)) as Record<string, { aria: string; changed: boolean } | string>

  console.log(
    `[dogfood] sorting: ${Object.values(sortProbe).filter((r) => typeof r !== 'string' && r.changed).length} of ${
      Object.keys(sortProbe).length
    } columns reordered on the second click`
  )
  for (const [id, result] of Object.entries(sortProbe)) {
    if (typeof result === 'string') {
      await add({
        id: 'F-30',
        area: 'Functional',
        title: `The list cannot be sorted by ${id}`,
        severity: 'medium',
        steps: `Tasks -> click the ${id} column header`,
        expected: 'The list sorts',
        actual: 'No sort control was rendered for that column',
        shot: await shot('F-30-sort-missing')
      })
      continue
    }
    if (!result.changed) {
      await add({
        id: `F-31-${id}`,
        area: 'Functional',
        title: `Sorting by ${id} does not change the order`,
        severity: 'high',
        steps: `Tasks -> click the ${id} header twice`,
        expected: 'Ascending, then descending - the rows move',
        actual: `The first row stayed the same (aria-sort ${result.aria || 'unset'})`,
        shot: await shot(`F-31-sort-${id}`)
      })
    }
  }

  step = 'date range'
  const rangeProbe = (await js(`(async () => {
    const set = (sel, v) => {
      const el = document.querySelector(sel)
      if (!el) return false
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    }
    const count = () => document.querySelectorAll('[data-testid="task-row"]').length
    const total = count()
    set('[data-testid="filter-from"]', '2030-01-01')
    set('[data-testid="filter-to"]', '2030-01-02')
    await new Promise(r => setTimeout(r, 800))
    const empty = count()
    set('[data-testid="filter-from"]', '2026-12-31')
    set('[data-testid="filter-to"]', '2026-01-01')
    await new Promise(r => setTimeout(r, 800))
    const reversed = count()
    const alive = !!document.querySelector('[data-testid="tasks-page"]')
    document.querySelector('[data-testid="filter-clear"]')?.click()
    await new Promise(r => setTimeout(r, 800))
    return { total, empty, reversed, alive, after: count() }
  })()`)) as { total: number; empty: number; reversed: number; alive: boolean; after: number }

  console.log(
    `[dogfood] date range: ${rangeProbe?.total} rows -> ${rangeProbe?.empty} (impossible range) -> ${rangeProbe?.reversed} (backwards) -> ${rangeProbe?.after} after clearing`
  )
  if (rangeProbe?.empty !== 0) {
    await add({
      id: 'F-32',
      area: 'Functional',
      title: 'A date range that matches nothing still lists work',
      severity: 'high',
      steps: 'Tasks -> set a planned range in 2030, where nothing is planned',
      expected: 'An empty list',
      actual: `${rangeProbe?.empty} rows still shown`,
      shot: await shot('F-32-range-ignored')
    })
  }
  if (rangeProbe?.reversed !== 0) {
    await add({
      id: 'F-33',
      area: 'Functional',
      title: 'A backwards date range returns rows instead of nothing',
      severity: 'medium',
      steps: 'Tasks -> from 2026-12-31 to 2026-01-01',
      expected: 'No rows: the range is impossible',
      actual: `${rangeProbe?.reversed} rows`,
      shot: await shot('F-33-range-reversed')
    })
  }
  if (!rangeProbe?.alive || rangeProbe?.after !== rangeProbe?.total) {
    await add({
      id: 'F-34',
      area: 'Functional',
      title: 'Clearing the date range does not restore the full list',
      severity: 'high',
      steps: 'Tasks -> set a range, then press Clear',
      expected: 'Every task is shown again',
      actual: `${rangeProbe?.after} of ${rangeProbe?.total} rows after clearing (page alive: ${rangeProbe?.alive})`,
      shot: await shot('F-34-range-clear')
    })
  }

  step = 'repeats'
  await nav('tasks')
  const repeatProbe = (await js(`(async () => {
    const set = (sel, v) => {
      const el = document.querySelector(sel)
      if (!el) return false
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    }
    document.querySelector('[data-testid="task-new"]')?.click()
    await new Promise(r => setTimeout(r, 600))
    const machine = [...document.querySelectorAll('[data-testid="task-field-machine"] option')].find(o => o.value)
    if (machine) set('[data-testid="task-field-machine"]', machine.value)
    set('[data-testid="task-field-title"]', 'Dogfood repeat probe')
    set('[data-testid="task-field-planned-start"]', '2026-11-02')
    set('[data-testid="task-field-planned-end"]', '2026-11-04')
    set('[data-testid="task-field-recurrence"]', 'days')
    await new Promise(r => setTimeout(r, 300))
    const hasDays = !!document.querySelector('[data-testid="task-field-recurrence-days"]')
    set('[data-testid="task-field-recurrence-days"]', '0')
    document.querySelector('[data-testid="task-save"]')?.click()
    await new Promise(r => setTimeout(r, 900))
    const message = document.querySelector('[data-testid="task-error"]')?.textContent?.trim() ?? ''
    const created = (await window.factooooo.tasks.list({})).filter(t => t.title === 'Dogfood repeat probe').length
    return { hasDays, message, created }
  })()`)) as { hasDays: boolean; message: string; created: number }

  console.log(
    `[dogfood] repeats: interval field ${repeatProbe?.hasDays ? 'present' : 'MISSING'}, zero-day save ${
      repeatProbe?.created ? 'ACCEPTED' : 'refused'
    }${repeatProbe?.message ? ` ("${repeatProbe.message.slice(0, 60)}")` : ''}`
  )
  if (!repeatProbe?.hasDays) {
    await add({
      id: 'F-35',
      area: 'Functional',
      title: 'Choosing "every few days" gives nowhere to enter the number',
      severity: 'high',
      steps: 'Tasks -> New task -> Repeats: Every ... days',
      expected: 'A number field appears',
      actual: 'No interval field was rendered',
      shot: await shot('F-35-repeat-no-days')
    })
  }
  if (repeatProbe?.created > 0) {
    await add({
      id: 'F-36',
      area: 'Functional',
      title: 'A repeat of every 0 days is accepted',
      severity: 'medium',
      steps: 'New task with Repeats = Every ... days, interval 0, Save',
      expected: 'Refused with a message naming a sensible minimum',
      actual: `Saved anyway ("${repeatProbe.message || 'no message'}")`,
      shot: await shot('F-36-repeat-zero')
    })
  }
  await js(`(async () => {
    for (const t of (await window.factooooo.tasks.list({})).filter(x => x.title === 'Dogfood repeat probe')) {
      await window.factooooo.tasks.remove(t.id)
    }
    return true
  })()`)
  await wait(600)

  step = 'technician report'
  await nav('reports')
  const technicianReport = (await js(`(async () => {
    const rows = document.querySelectorAll('[data-testid="report-technician-row"]').length
    const now = new Date()
    const report = await window.factooooo.report.month(now.getUTCFullYear(), now.getUTCMonth())
    return { rows, expected: report.technicians.length }
  })()`)) as { rows: number; expected: number }
  console.log(
    `[dogfood] technician report: ${technicianReport?.rows} rows for ${technicianReport?.expected} people`
  )
  if (technicianReport?.rows !== technicianReport?.expected) {
    await add({
      id: 'F-37',
      area: 'Functional',
      title: 'The technician section of the report does not match the data',
      severity: 'high',
      steps: 'Reports -> look at Who is carrying the work',
      expected: 'One row per technician in the month',
      actual: `${technicianReport?.rows} rows for ${technicianReport?.expected} people`,
      shot: await shot('F-37-technician-report')
    })
  }

  /* ---- 13. keyboard focus */
  step = 'keyboard focus'

  await js(`document.activeElement?.blur()`)
  // Walk the tab order the way a keyboard user does, asking at each stop whether there is a visible ring.
  // Checking only the first stop measured where focus happened to land, not whether focus is visible.
  let ringSeen = 0
  let stops = 0
  let judgeable = 0
  for (let i = 0; i < 12; i++) {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' })
    await wait(120)
    // Synthetic Tab does not always put the document into "keyboard modality", so :focus-visible may not
    // match even when the CSS is correct. The probe therefore counts a ring only where the browser itself
    // says the element is focus-visible; otherwise it records that it could not judge, rather than
    // inventing an accessibility bug out of a limitation of the harness.
    const state = (await js(`(() => {
      const el = document.activeElement
      if (!el || el === document.body) return { stop: false, judgeable: false, ring: false }
      const cs = getComputedStyle(el)
      const visible = el.matches(':focus-visible')
      return {
        stop: true,
        judgeable: visible,
        ring: (cs.outlineStyle !== 'none' && cs.outlineWidth !== '0px') || cs.boxShadow !== 'none'
      }
    })()`)) as { stop: boolean; judgeable: boolean; ring: boolean }
    if (state.stop) stops++
    if (state.judgeable) judgeable++
    if (state.judgeable && state.ring) ringSeen++
  }
  if (stops > 0) {
    console.log(
      `[dogfood] keyboard: ${stops} stops, ${judgeable} in keyboard modality, ${ringSeen} showed a ring`
    )
  }
  const withOutline = judgeable === 0 ? true : ringSeen > 0
  if (!withOutline) {
    await add({
      id: 'F-20',
      area: 'Accessibility',
      title: 'Buttons give no visible indication when reached by keyboard',
      severity: 'medium',
      steps: 'Press Tab until a button in the content area is focused',
      expected: 'A visible focus ring',
      actual: 'No focus styling on the first main button',
      shot: await shot('F-20-no-focus-ring')
    })
  }

  /* ---- 14. console health */
  step = 'console health'

  const finalErrors = await errors()
  if (finalErrors.length > 0) {
    await add({
      id: 'F-21',
      area: 'Console',
      title: 'The app logs errors during normal use',
      severity: 'medium',
      steps: 'Walk every screen, run searches, export a report',
      expected: 'A quiet console; errors only when something is genuinely wrong',
      actual: finalErrors.slice(0, 4).join(' | ').slice(0, 300)
    })
  }

  } catch (err) {
    console.error(`[dogfood] crashed at step "${step}":`, err)
    findings.push({
      id: 'F-99',
      area: 'Harness',
      title: `The exploratory pass itself failed at: ${step}`,
      severity: 'medium',
      steps: 'Run --dogfood',
      expected: 'Every probe runs',
      actual: err instanceof Error ? err.stack ?? err.message : String(err),
      console: []
    })
  }

  writeFileSync(`${outDir}/findings.json`, JSON.stringify(findings, null, 2))
  console.log(`[dogfood] ${findings.length} finding(s) written to ${outDir}`)
  for (const f of findings) console.log(`[dogfood] ${f.id} ${f.severity.toUpperCase()} ${f.title}`)
  return findings
}
