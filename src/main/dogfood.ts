import { BrowserWindow } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'

/**
 * Exploratory QA ("dogfood") pass.
 *
 * The self-test asserts that known-good paths keep working. This is the opposite exercise: it goes
 * looking for trouble — boundary values, rapid clicks, junk input, destructive buttons, hostile text —
 * and records what happened rather than what should have happened. Every finding carries the steps,
 * the console output and a screenshot, because a bug report without evidence is an opinion.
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

interface Ctx {
  js: (code: string) => Promise<unknown>
  wait: (ms: number) => Promise<void>
  shot: (name: string) => Promise<string>
  errors: () => Promise<string[]>
  clearErrors: () => Promise<void>
  findings: Finding[]
  add: (f: Omit<Finding, 'console'> & { console?: string[] }) => Promise<void>
}

const str = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v))
void str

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

  // Capture uncaught renderer errors, which the console hook alone would miss.
  await js(`(() => {
    window.__qa = []
    addEventListener('error', (e) => window.__qa.push('uncaught: ' + (e.message || '')))
    addEventListener('unhandledrejection', (e) => window.__qa.push('rejection: ' + String(e.reason)))
    return true
  })()`)

  // The exploratory probes below target the classic workspace; the app now opens on the dashboard.
  await js(`document.querySelector('[data-nav-primary]')?.click()`)
  await wait(800)

  const errors = async () => {
    const pageErrors = ((await js(`window.__qa || []`)) as string[]) ?? []
    return [...consoleErrors, ...pageErrors].filter(Boolean)
  }
  const clearErrors = async () => {
    consoleErrors.length = 0
    await js(`window.__qa = []`)
  }

  const add: Ctx['add'] = async (f) => {
    const console = (await errors()).slice(-6)
    findings.push({ ...f, console })
    await clearErrors()
  }

  const setInput = (selector: string, value: string) =>
    js(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      if (!el) return false
      const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLSelectElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set
      setter.call(el, ${JSON.stringify(value)})
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    })()`)

  const click = (selector: string) => js(`document.querySelector(${JSON.stringify(selector)})?.click() ?? false`)

  const tab = (label: string) =>
    js(
      `(() => { const b = [...document.querySelectorAll('button[role="tab"]')].find(x => x.textContent?.startsWith(${JSON.stringify(
        label
      )})); if (!b) return false; b.click(); return true })()`
    )

  const openPalette = async () => {
    await click('[data-testid="guide-open"]')
    await wait(350)
  }

  const typeQuery = async (q: string) => {
    await setInput('[data-testid="guide-input"]', q)
    await wait(1900)
  }

  const answerText = async () =>
    String(
      (await js(
        `(document.querySelector('[data-testid="ask-answer"]')?.textContent ?? document.querySelector('[data-testid="ask-error"]')?.textContent ?? '').replace(/\\s+/g, ' ')`
      )) ?? ''
    )

  /* ------------------------------------------------------------------ 1. counts agree */

  const counts = (await js(`(async () => {
    const s = await window.factooooo.maintenance.summary()
    const today = await window.factooooo.maintenance.today(7)
    const schedule = await window.factooooo.maintenance.schedule()
    return {
      summaryOverdue: s.overdue,
      scheduleOverdue: schedule.filter(r => r.state === 'overdue').length,
      todayRows: today.length,
      badge: document.querySelector('[role="tablist"] button:nth-child(1)')?.textContent ?? ''
    }
  })()`)) as {
    summaryOverdue: number
    scheduleOverdue: number
    todayRows: number
    badge: string
  }
  if (counts.summaryOverdue !== counts.scheduleOverdue || counts.todayRows < counts.summaryOverdue) {
    await add({
      id: 'F-01',
      area: 'Numbers',
      title: 'Summary KPI and the schedule disagree about how many jobs are overdue',
      severity: 'high',
      steps: 'Open the app, compare the Overdue KPI with the Schedule tab filtered to Overdue',
      expected: 'The KPI, the badge and the rows all describe the same set of jobs',
      actual: `KPI ${counts.summaryOverdue}, schedule ${counts.scheduleOverdue}, worklist ${counts.todayRows}`
    })
  }

  /* ------------------------------------------------------------------ 2. horizon switch */

  await tab('Today')
  await wait(400)
  const horizonCounts: number[] = []
  for (const label of ['Overdue only', '7 days', '14 days', '30 days']) {
    await js(
      `[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === ${JSON.stringify(label)})?.click()`
    )
    await wait(450)
    horizonCounts.push((await js(`document.querySelectorAll('[data-today-plan]').length`)) as number)
  }
  if (horizonCounts[0] > horizonCounts[3]) {
    await add({
      id: 'F-02',
      area: 'Today',
      title: 'Widening the horizon shows fewer jobs than "overdue only"',
      severity: 'medium',
      steps: 'Today tab → click Overdue only → then 30 days',
      expected: 'A wider window never contains fewer jobs than a narrower one',
      actual: `Counts: overdue-only ${horizonCounts[0]}, 7d ${horizonCounts[1]}, 14d ${horizonCounts[2]}, 30d ${horizonCounts[3]}`
    })
  }

  /* ------------------------------------------------------------------ 3. defer boundary values */

  await tab('Today')
  await wait(300)
  await js(
    `document.querySelector('[data-today-trigger="calendar"] [data-testid="today-defer"]')?.click()`
  )
  await wait(300)

  // 3a. zero days
  await setInput('[data-testid="today-days"]', '0')
  await click('[data-testid="today-confirm"]')
  await wait(1100)
  const zeroResult = (await js(`({
    toast: document.querySelector('[data-testid="toast"]')?.textContent ?? '',
    alert: document.querySelector('[role="alert"]')?.textContent ?? '',
    formStillOpen: !!document.querySelector('[data-testid="today-days"]')
  })`)) as { toast: string; alert: string; formStillOpen: boolean }
  if (!zeroResult.toast && !zeroResult.alert) {
    await add({
      id: 'F-03',
      area: 'Defer',
      title: 'Deferring by 0 days fails silently',
      severity: 'high',
      steps: 'Today → Defer on a calendar job → set days to 0 → confirm',
      expected: 'A clear message that a deferral must be at least one day',
      actual: `No toast and no error message; form still open: ${zeroResult.formStillOpen}`,
      shot: await shot('F-03-defer-zero')
    })
  } else if (/Error invoking remote method|IpcInputError|TypeError|Cannot read propert|is not a function/i.test(zeroResult.alert)) {
    await add({
      id: 'F-03',
      area: 'Defer',
      title: 'Invalid deferral shows a raw technical error',
      severity: 'medium',
      steps: 'Today → Defer → days = 0 → confirm',
      expected: 'A plain sentence a technician understands',
      actual: `Banner reads: "${zeroResult.alert.replace(/\s+/g, ' ').slice(0, 120)}"`,
      shot: await shot('F-03-defer-zero-raw')
    })
  }

  // 3b. absurd number of days
  await setInput('[data-testid="today-days"]', '4000')
  await click('[data-testid="today-confirm"]')
  await wait(1100)
  const hugeResult = (await js(`({
    toast: document.querySelector('[data-testid="toast"]')?.textContent ?? '',
    alert: document.querySelector('[role="alert"]')?.textContent ?? ''
  })`)) as { toast: string; alert: string }
  if (!hugeResult.toast && !hugeResult.alert) {
    await add({
      id: 'F-04',
      area: 'Defer',
      title: 'Deferring by 4000 days fails silently',
      severity: 'medium',
      steps: 'Today → Defer → days = 4000 → confirm',
      expected: 'A message that the value is out of range',
      actual: 'Nothing happened on screen'
    })
  }

  // 3c. a legitimate deferral, for later probes
  await setInput('[data-testid="today-days"]', '21')
  await click('[data-testid="today-confirm"]')
  await wait(1100)
  await clearErrors()

  /* ------------------------------------------------------------------ 4. rapid double click */

  await tab('Today')
  await wait(300)
  const beforeDouble = (await js(`window.factooooo.maintenance.history(500).then(h => h.length)`)) as number
  const targetPlan = (await js(
    `document.querySelector('[data-today-plan]')?.getAttribute('data-today-plan') ?? null`
  )) as string | null
  if (targetPlan) {
    await js(`(() => {
      const li = document.querySelector('[data-today-plan="${targetPlan}"]')
      const b = li?.querySelector('[data-testid="today-done"]')
      b?.click(); b?.click(); b?.click()
      return true
    })()`)
    await wait(1600)
    const afterDouble = (await js(`window.factooooo.maintenance.history(500).then(h => h.length)`)) as number
    const added = afterDouble - beforeDouble
    if (added > 1) {
      await add({
        id: 'F-05',
        area: 'Today',
        title: 'Clicking Done three times in quick succession records the job three times',
        severity: 'critical',
        steps: 'Today → click the Done button on one row three times as fast as possible',
        expected: 'One completion, and the button disabled after the first click',
        actual: `${added} completion records were written for a single job`,
        shot: await shot('F-05-double-done')
      })
    }
  }

  /* ------------------------------------------------------------------ 5. meter reading edges */

  await tab('Assets')
  await wait(400)
  await click('[data-testid="meter-edit"]')
  await wait(300)
  const currentHours = (await js(`document.querySelector('[data-testid="meter-hours"]')?.value ?? ''`)) as string

  // 5a. a lower reading than the current one
  await setInput('[data-testid="meter-hours"]', String(Number(currentHours) - 100))
  await click('[data-testid="meter-save"]')
  await wait(1200)
  const backwards = (await js(`({
    inline: document.querySelector('tr[data-asset-id] + tr')?.textContent ?? '',
    toast: document.querySelector('[data-testid="toast"]')?.textContent ?? ''
  })`)) as { inline: string; toast: string }
  if (!/backwards|rejected/i.test(backwards.inline + backwards.toast)) {
    await add({
      id: 'F-06',
      area: 'Meter',
      title: 'A backwards meter reading is accepted without complaint',
      severity: 'critical',
      steps: 'Assets → Reading → lower the hours below the current value → Save',
      expected: 'Refused with an explanation, because a counter cannot go backwards',
      actual: `Screen says: "${(backwards.inline + backwards.toast).replace(/\s+/g, ' ').slice(0, 120)}"`,
      shot: await shot('F-06-backwards-reading')
    })
  }

  // 5b. an empty reading
  await setInput('[data-testid="meter-hours"]', '')
  await setInput('[data-testid="meter-cycles"]', '')
  const beforeEmpty = (await js(`window.factooooo.maintenance.assets().then(a => a[0].runtimeHours)`)) as number
  await click('[data-testid="meter-save"]')
  await wait(1200)
  const emptyResult = (await js(`({
    toast: document.querySelector('[data-testid="toast"]')?.textContent ?? '',
    hours: 0
  })`)) as { toast: string; hours: number }
  const afterEmpty = (await js(`window.factooooo.maintenance.assets().then(a => a[0].runtimeHours)`)) as number
  if (/Reading saved/i.test(emptyResult.toast) && beforeEmpty === afterEmpty) {
    await add({
      id: 'F-07',
      area: 'Meter',
      title: 'Saving an empty reading reports success but changes nothing',
      severity: 'medium',
      steps: 'Assets → Reading → clear both fields → Save',
      expected: 'Either ask for a value or say nothing was changed',
      actual: `Shows "Reading saved" while the asset still reads ${afterEmpty} h`,
      shot: await shot('F-07-empty-reading')
    })
  }

  /* ------------------------------------------------------------------ 6. hostile search input */

  await openPalette()
  await typeQuery(`' OR 1=1 --`)
  const injection = await answerText()
  if (/sql|syntax|error|near "/i.test(injection)) {
    await add({
      id: 'F-08',
      area: 'Search',
      title: 'A quote in the search box produces a database error',
      severity: 'high',
      steps: `Open search (Ctrl+K) → type: ' OR 1=1 --`,
      expected: 'Either no results or a normal answer; the query is parameterised',
      actual: injection.slice(0, 160),
      shot: await shot('F-08-injection')
    })
  }

  await typeQuery('a'.repeat(500))
  const longQuery = (await js(`({
    answer: document.querySelector('[data-testid="ask-answer"]')?.textContent ?? '',
    error: document.querySelector('[data-testid="ask-error"]')?.textContent ?? ''
  })`)) as { answer: string; error: string }
  if (/invalid|error|too long|string/i.test(longQuery.error) && !/could not|couldn't/i.test(longQuery.error)) {
    await add({
      id: 'F-09',
      area: 'Search',
      title: 'A very long search shows a raw technical error',
      severity: 'low',
      steps: 'Open search → paste 500 characters',
      expected: 'A plain message such as "that search is too long"',
      actual: longQuery.error.replace(/\s+/g, ' ').slice(0, 140),
      shot: await shot('F-09-long-query')
    })
  }

  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await wait(400)

  /* ------------------------------------------------------------------ 7. layout and truncation */

  const overflowing = (await js(`(() => {
    const bad = []
    for (const el of document.querySelectorAll('main *')) {
      if (el.closest('.sr-only') || el.classList.contains('sr-only')) continue
      const cs = getComputedStyle(el)
      if (cs.position === 'absolute' && (cs.clip !== 'auto' || cs.clipPath !== 'none')) continue
      const r = el.getBoundingClientRect()
      if (r.width > 0 && el.scrollWidth > el.clientWidth + 2 && !['auto','scroll'].includes(cs.overflowX)) {
        bad.push({ tag: el.tagName, text: (el.textContent || '').trim().slice(0, 40), over: el.scrollWidth - el.clientWidth })
      }
    }
    return bad.slice(0, 8)
  })()`)) as { tag: string; text: string; over: number }[]
  if (overflowing.length > 0) {
    await add({
      id: 'F-10',
      area: 'Layout',
      title: 'Text is clipped where it spills out of its box',
      severity: 'low',
      steps: 'View each tab at the default window size and look for clipped text',
      expected: 'Long names truncate with an ellipsis instead of spilling',
      actual: overflowing.map((o) => `${o.tag} "${o.text}" overflows by ${o.over}px`).join('; '),
      shot: await shot('F-10-overflow')
    })
  }

  // narrow window: the app must stay usable at its own minimum size
  const original = win.getBounds()
  win.setBounds({ ...original, width: 1100, height: 700 })
  await wait(700)
  const narrow = (await js(`({
    horizontalScroll: document.querySelector('main')?.scrollWidth > document.querySelector('main')?.clientWidth,
    buttonsVisible: [...document.querySelectorAll('main button')].filter(b => b.getBoundingClientRect().width > 0).length
  })`)) as { horizontalScroll: boolean; buttonsVisible: number }
  const narrowShot = await shot('F-11-narrow-window')
  win.setBounds(original)
  await wait(400)
  if (narrow.horizontalScroll) {
    await add({
      id: 'F-11',
      area: 'Layout',
      title: 'At the minimum window size the workspace scrolls sideways',
      severity: 'medium',
      steps: 'Resize the window to 1100 × 700 (the smallest it allows)',
      expected: 'Content reflows; nothing is hidden behind a sideways scroll',
      actual: 'The main area is wider than the window and scrolls horizontally',
      shot: narrowShot
    })
  }

  /* ------------------------------------------------------------------ 8. destructive action */

  const resetBefore = (await js(`window.factooooo.maintenance.history(500).then(h => h.length)`)) as number
  await js(
    `[...document.querySelectorAll('button')].find(b => b.textContent?.includes('Reset demo data'))?.click()`
  )
  await wait(1400)
  const resetAfter = (await js(`window.factooooo.maintenance.history(500).then(h => h.length)`)) as number
  const dialogSeen = (await js(`!!document.querySelector('[role="dialog"], [role="alertdialog"]')`)) as boolean
  if (!dialogSeen && resetAfter !== resetBefore) {
    await add({
      id: 'F-12',
      area: 'Data',
      title: 'Reset demo data wipes the database on a single click, with no confirmation',
      severity: 'high',
      steps: 'Scroll to the bottom of the workspace → click Reset demo data',
      expected: 'A confirmation step, or an undo, before history is destroyed',
      actual: `History went from ${resetBefore} to ${resetAfter} rows immediately`,
      shot: await shot('F-12-reset-no-confirm')
    })
  }
  if (dialogSeen) {
    // Leave the app as we found it, and prove the dialog can be dismissed.
    await js(
      `[...document.querySelectorAll('[data-testid="reset-dialog"] button')].find(b => /Keep|Cancel/i.test(b.textContent || ''))?.click()`
    )
    await wait(400)
    const dismissed = (await js(`!document.querySelector('[data-testid="reset-dialog"]')`)) as boolean
    if (!dismissed) {
      await add({
        id: 'F-15',
        area: 'Data',
        title: 'The reset confirmation cannot be dismissed',
        severity: 'critical',
        steps: 'Click Reset demo data, then choose "Keep my data"',
        expected: 'The dialog closes and nothing is deleted',
        actual: 'The dialog stayed open',
        shot: await shot('F-15-reset-stuck')
      })
    }
  }

  /* ------------------------------------------------------------------ 9. keyboard reachability */

  await js(`document.activeElement?.blur()`)
  const focusables = (await js(`document.querySelectorAll('button, input, select, a[href], [tabindex]:not([tabindex="-1"])').length`)) as number
  const withOutline = (await js(`(() => {
    const b = document.querySelector('main button')
    if (!b) return false
    b.focus()
    const s = getComputedStyle(b)
    return (s.outlineStyle !== 'none' && s.outlineWidth !== '0px') || s.boxShadow !== 'none'
  })()`)) as boolean
  if (!withOutline) {
    await add({
      id: 'F-13',
      area: 'Accessibility',
      title: 'Buttons give no visible indication when reached by keyboard',
      severity: 'medium',
      steps: 'Press Tab until a button is focused and look at it',
      expected: 'A visible focus ring, so keyboard users can see where they are',
      actual: `${focusables} focusable controls, but the first main button shows no focus styling`,
      shot: await shot('F-13-no-focus-ring')
    })
  }

  /* ------------------------------------------------------------------ 10. console health */

  const finalErrors = await errors()
  if (finalErrors.length > 0) {
    await add({
      id: 'F-14',
      area: 'Console',
      title: 'The app logs errors during normal use',
      severity: 'medium',
      steps: 'Walk the four tabs and run a few searches',
      expected: 'A quiet console; errors only when something is genuinely wrong',
      actual: finalErrors.slice(0, 4).join(' | ').slice(0, 300)
    })
  }

  writeFileSync(`${outDir}/findings.json`, JSON.stringify(findings, null, 2))
  console.log(`[dogfood] ${findings.length} finding(s) written to ${outDir}`)
  for (const f of findings) console.log(`[dogfood] ${f.id} ${f.severity.toUpperCase()} ${f.title}`)
  return findings
}
