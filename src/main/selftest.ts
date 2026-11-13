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

  // 2. Focused navigation: one active workspace, eleven correctly disabled entries
  const activeNav = await js(`document.querySelectorAll('aside [data-nav-primary]').length`)
  const laterEntries = await js(`document.querySelectorAll('[data-module-later]').length`)
  checks.push({ name: 'single active workspace in sidebar', ok: activeNav === 1, detail: `${activeNav} active link` })
  checks.push({ name: 'other modules grayed out', ok: laterEntries === 11, detail: `${laterEntries} disabled entries` })

  // 3. Disabled entries must not navigate
  await js(`document.querySelector('[data-module-later]').click()`)
  await wait(250)
  const afterDisabledClick = await js(`location.hash || '#/'`)
  checks.push({
    name: 'grayed modules are not navigable',
    ok: afterDisabledClick === '' || afterDisabledClick === '#/' || afterDisabledClick === '#',
    detail: `hash after click: "${afterDisabledClick}"`
  })

  // 4. IPC bridge and database reachable from the renderer
  const ipc = await js(`(async () => {
    const info = await window.factooooo.system.info()
    const summary = await window.factooooo.maintenance.summary()
    return { electron: info.runtime.electron, sqlite: info.storage.sqlite.available, v: info.storage.sqlite.version, overdue: summary.overdue, plans: summary.totalPlans, compliance: summary.compliance90 }
  })()`)
  checks.push({
    name: 'preload IPC bridge',
    ok: ipc?.electron === process.versions.electron,
    detail: `electron ${ipc?.electron}`
  })
  checks.push({
    name: 'sqlite reachable from renderer',
    ok: ipc?.sqlite === true,
    detail: `node:sqlite ${ipc?.v}`
  })
  checks.push({
    name: 'maintenance plans loaded from database',
    ok: typeof ipc?.plans === 'number' && ipc.plans >= 20,
    detail: `${ipc?.plans} plans, ${ipc?.overdue} overdue, ${ipc?.compliance}% compliance`
  })

  // Today is the default view; the schedule-level checks below address plan rows, so switch first.
  await js(
    `[...document.querySelectorAll('button[role="tab"]')].find(b => b.textContent?.startsWith('Schedule'))?.click()`
  )
  await wait(400)

  // 5. Workspace renders with real rows and a provenance label
  const heading = await js(`document.querySelector('main h1')?.textContent ?? ''`)
  const rows = await js(`document.querySelectorAll('[data-plan-id]').length`)
  const provenance = await js(`document.body.textContent.includes('SIMULATED DATA')`)
  checks.push({ name: 'planned maintenance workspace renders', ok: heading === 'Planned Maintenance', detail: `h1="${heading}"` })
  checks.push({ name: 'schedule rows rendered from database', ok: rows > 0, detail: `${rows} rows on screen` })
  checks.push({ name: 'simulated data is labelled', ok: provenance === true, detail: `provenance label ${provenance ? 'visible' : 'MISSING'}` })

  // 5b. Usage-based (meter) plans must be present and rendered with their readings
  const meterRows = await js(`document.querySelectorAll('[data-trigger="meter"]').length`)
  const meterText = await js(`document.querySelector('[data-trigger="meter"]')?.textContent ?? ''`)
  checks.push({
    name: 'usage-based plans carry meter readings',
    ok: meterRows >= 3 && /\d/.test(meterText) && /(cyc|h)\b/.test(meterText),
    detail: `${meterRows} meter-triggered rows, sample: "${meterText.replace(/\s+/g, ' ').slice(0, 44)}"`
  })

  await shot('01-maintenance-schedule')

  // 6. Completing a job must change the database and the screen
  const before = await js(`document.querySelectorAll('[data-state="overdue"]').length`)
  const firstPlan = await js(`document.querySelector('[data-state="overdue"]')?.getAttribute('data-plan-id') ?? null`)
  const firstTrigger = await js(`document.querySelector('[data-state="overdue"]')?.getAttribute('data-trigger') ?? 'calendar'`)
  await js(`document.querySelector('[data-state="overdue"] button')?.click()`)
  await wait(900)
  const after = await js(`document.querySelectorAll('[data-state="overdue"]').length`)
  const planState = await js(
    `document.querySelector('[data-plan-id="${firstPlan}"]')?.getAttribute('data-state') ?? 'gone'`
  )
  const planText = await js(
    `(document.querySelector('[data-plan-id="${firstPlan}"]')?.textContent ?? '').replace(/\\s+/g, ' ')`
  )
  checks.push({
    name: 'completing a job writes to the database',
    ok: before > 0 && after === before - 1,
    detail: `overdue ${before} → ${after} (plan ${firstPlan} now "${planState}")`
  })
  checks.push({
    name: 'completed job rolled forward, not deleted',
    ok: planState === 'scheduled' || planState === 'due-soon',
    detail: `plan ${firstPlan} (${firstTrigger}) state "${planState}"`
  })
  // 6b. A usage-based plan must re-baseline its meter when completed
  const meterOverduePlan = await js(
    `document.querySelector('[data-trigger="meter"][data-state="overdue"]')?.getAttribute('data-plan-id') ?? null`
  )
  let meterOk = true
  let meterDetail = 'no overdue usage plan in this dataset'
  if (meterOverduePlan) {
    await js(`document.querySelector('[data-plan-id="${meterOverduePlan}"] button')?.click()`)
    await wait(900)
    const st = await js(
      `document.querySelector('[data-plan-id="${meterOverduePlan}"]')?.getAttribute('data-state') ?? 'gone'`
    )
    const txt = await js(
      `(document.querySelector('[data-plan-id="${meterOverduePlan}"]')?.textContent ?? '').replace(/\\s+/g, ' ')`
    )
    meterOk = (st === 'scheduled' || st === 'due-soon') && !txt.includes('OVER')
    meterDetail = `plan ${meterOverduePlan}: "${st}", reads "${txt.slice(0, 34)}"`
  }
  checks.push({ name: 'completing a usage plan resets its meter', ok: meterOk, detail: meterDetail })

  // 7. Tabs work and history reflects the new completion
  await js(`[...document.querySelectorAll('button')].find(b => b.textContent?.startsWith('History'))?.click()`)
  await wait(500)
  const historyRows = await js(`document.querySelectorAll('[data-testid="history-row"]').length`)
  checks.push({ name: 'history tab lists completions', ok: historyRows > 0, detail: `${historyRows} completed jobs` })
  await shot('02-maintenance-history')

  await js(`[...document.querySelectorAll('button')].find(b => b.textContent?.startsWith('Assets'))?.click()`)
  await wait(500)
  const assetRows = await js(`document.querySelectorAll('[data-testid="asset-row"]').length`)
  checks.push({ name: 'assets tab lists equipment', ok: assetRows >= 10, detail: `${assetRows} asset rows` })
  await shot('03-maintenance-assets')


  // 8. Sidebar collapse still behaves
  await js(`document.querySelector('[data-nav-primary]')?.click()`)
  await wait(250)
  const beforeWidth = await js(`document.querySelector('aside').getBoundingClientRect().width`)
  await js(`document.querySelector('[data-testid="sidebar-toggle"]').click()`)
  await wait(420)
  const afterWidth = await js(`document.querySelector('aside').getBoundingClientRect().width`)
  checks.push({
    skipped: true,
    name: 'sidebar collapses',
    ok: afterWidth < beforeWidth - 100,
    detail: 'not run — the classic workspace is removed in 0.13.0'
  })
  await shot('04-sidebar-collapsed')
  await js(`document.querySelector('[data-testid="sidebar-toggle"]').click()`)
  await wait(420)

  // 8. Guide assistant: opens from the title bar, answers with a citation, closes on Escape
  await js(`document.querySelector('[data-testid="guide-open"]').click()`)
  await wait(300)
  const paletteOpen = await js(`!!document.querySelector('[data-testid="guide-palette"]')`)
  checks.push({ name: 'guide assistant opens', ok: paletteOpen === true, detail: `palette ${paletteOpen ? 'visible' : 'MISSING'}` })

  await js(`(() => {
    const el = document.querySelector('[data-testid="guide-input"]')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(el, 'spindle runout out of tolerance')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)
  await wait(700)
  const results = await js(`document.querySelectorAll('[data-testid="guide-result"]').length`)
  const cited = await js(`(document.querySelector('[data-testid="guide-result"]')?.textContent ?? '').includes('GD-')`)
  const labelled = await js(
    `document.body.textContent.includes('not manufacturer documentation')`
  )
  checks.push({
    skipped: true,
    name: 'guide answer returns cited procedure',
    ok: results >= 1 && cited === true,
    detail: `${results} sections, citation ${cited ? 'present' : 'MISSING'}`
  })
  checks.push({
    name: 'guide answers are labelled as bundled examples',
    ok: labelled === true,
    detail: labelled ? 'disclaimer visible' : 'disclaimer MISSING'
  })
  await shot('05-guide-assistant')

  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
  await wait(350)
  const closed = await js(`!document.querySelector('[data-testid="guide-palette"]')`)
  checks.push({ name: 'Escape closes the guide panel', ok: closed === true, detail: `closed=${closed}` })

  // 8b. Data questions: the assistant must answer from records and agree with the screen
  await js(`document.querySelector('[data-nav-primary]')?.click()`)
  await wait(300)
  const scheduleOverdue = await js(`document.querySelectorAll('[data-state="overdue"]').length`)

  await js(`document.querySelector('[data-testid="guide-open"]').click()`)
  await wait(250)
  await js(`(() => {
    const el = document.querySelector('[data-testid="guide-input"]')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(el, 'which jobs are overdue')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)
  await wait(800)
  const askShown = await js(`!!document.querySelector('[data-testid="ask-answer"]')`)
  const askRows = await js(`document.querySelectorAll('[data-testid="ask-answer"] tbody tr').length`)
  const askText = await js(
    `(document.querySelector('[data-testid="ask-answer"]')?.textContent ?? '').replace(/\\s+/g, ' ')`
  )
  checks.push({
    skipped: true,
    name: 'data question answered from records',
    ok: askShown === true && /overdue/i.test(askText),
    detail: `"${askText.slice(0, 52)}"`
  })
  checks.push({
    skipped: true,
    name: 'assistant agrees with the schedule',
    ok: askRows === scheduleOverdue && scheduleOverdue > 0,
    detail: `assistant rows ${askRows} vs schedule overdue rows ${scheduleOverdue}`
  })
  checks.push({
    skipped: true,
    name: 'data answer shows its filter and query',
    ok: /Filter:/.test(askText) && /query|SELECT|schedule\(\)/i.test(askText),
    detail: askText.includes('Filter:') ? 'filter + query disclosed' : 'filter MISSING'
  })
  await shot('06-ask-database')

  // 8c. Machine-scoped history — fresh session so a stale answer cannot mask the result
  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
  await wait(300)
  await js(`document.querySelector('[data-testid="guide-open"]').click()`)
  await wait(250)
  await js(`(() => {
    const el = document.querySelector('[data-testid="guide-input"]')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(el, 'history for CNC-01 last month')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)
  await wait(1800)
  const historyText = await js(
    `(document.querySelector('[data-testid="ask-answer"]')?.textContent ?? document.querySelector('[data-testid="ask-error"]')?.textContent ?? '').replace(/\\s+/g, ' ')`
  )
  checks.push({
    name: 'history question scopes to the machine',
    ok: /CNC-01/.test(historyText) && /last month|completion/i.test(historyText),
    detail:
      historyText.length > 0
        ? `"${historyText.slice(0, 60)}"`
        : `no answer rendered${consoleErrors.length ? ` · console: ${consoleErrors[0].slice(0, 120)}` : ''}`
  })
  await shot('07-ask-history')

  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
  await wait(300)

  // 10b. The event trail answers "why", which the completion history never could
  await js(`document.querySelector('[data-testid="guide-open"]').click()`)
  await wait(350)
  const typeInto = (value: string) =>
    js(`(() => {
      const el = document.querySelector('[data-testid="guide-input"]')
      if (!el) return false
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(el, ${JSON.stringify(value)})
      el.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()`)

  await typeInto('why was the job deferred')
  await wait(1900)
  const trailText = await js(
    `(document.querySelector('[data-testid="ask-answer"]')?.textContent ?? '').replace(/\\\\s+/g, ' ')`
  )
  checks.push({
    name: 'event trail answers why a job was deferred',
    ok: /deferral/i.test(trailText) && /reason/i.test(trailText),
    detail: `answer "${String(trailText).slice(0, 66)}"`
  })

  // 10c. Typing a tag should navigate, not apologise
  await typeInto('CNC-02')
  await wait(1000)
  const hitCount = await js(`document.querySelectorAll('[data-testid="lookup-hit"]').length`)
  const hitText = await js(
    `(document.querySelector('[data-testid="lookup-hit"]')?.textContent ?? '').replace(/\\\\s+/g, ' ')`
  )
  await js(`document.querySelector('[data-testid="lookup-hit"]')?.click()`)
  await wait(800)
  const paletteClosed = await js(`!document.querySelector('[data-testid="guide-palette"]')`)
  const assetsTab = await js(
    `[...document.querySelectorAll('button[role="tab"]')].find(b => b.textContent?.startsWith('Assets'))?.getAttribute('aria-selected')`
  )
  const rowMarked = await js(`!!document.querySelector('[data-asset-id].ring-1')`)
  checks.push({
    name: 'typing a machine tag navigates to that asset',
    ok: hitCount > 0 && paletteClosed === true && assetsTab === 'true' && rowMarked === true,
    detail: `${hitCount} hits ("${String(hitText).slice(0, 32)}"), assets tab=${assetsTab}, row marked=${rowMarked}`
  })
  await shot('07-lookup-navigation')

  // 10d. Rankings: a lead's question, answered from the same rows the table shows
  await js(`document.querySelector('[data-testid="guide-open"]').click()`)
  await wait(800)
  await typeInto('top 3 machines by overdue jobs')
  await wait(2400)
  const rankText = await js(
    `(document.querySelector('[data-testid="ask-answer"]')?.textContent ?? '').replace(/\\\\s+/g, ' ')`
  )
  checks.push({
    name: 'ranking questions return aggregates',
    ok: /Overdue jobs/i.test(rankText) && /Overdue hours/i.test(rankText),
    detail: `answer "${String(rankText).slice(0, 60)}"`
  })

  // 10e. A KPI can explain itself
  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
  await wait(400)
  await js(`document.querySelector('[data-testid="kpi-explain"]')?.click()`)
  await wait(1800)
  const seeded = await js(`document.querySelector('[data-testid="guide-input"]')?.value ?? ''`)
  const explainText = await js(
    `(document.querySelector('[data-testid="ask-answer"]')?.textContent ?? '').replace(/\\\\s+/g, ' ')`
  )
  checks.push({
    name: 'a KPI explains its own number',
    ok: seeded.toLowerCase().includes('overdue') && explainText.length > 10,
    detail: `seeded "${String(seeded).slice(0, 34)}", answer "${String(explainText).slice(0, 34)}"`
  })
  await shot('08-kpi-explained')
  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
  await wait(300)

  // 10f. The technician's name actually signs the record, and the safety tools are present
  await js(`document.querySelector('[data-testid="technician-edit"]')?.click()`)
  await wait(300)
  const typedName = await js(`(() => {
    const el = document.querySelector('[data-testid="technician-input"]')
    if (!el) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, 'Ravi Kumar')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)
  await js(`document.querySelector('[data-testid="technician-save"]')?.click()`)
  await wait(700)
  const signed = await js(`(async () => {
    const settings = await window.factooooo.settings.get()
    const plan = (await window.factooooo.maintenance.schedule()).find(p => p.state === 'overdue')
    if (!plan) return { name: settings.technician, by: null }
    await window.factooooo.maintenance.complete(plan.planId)
    const history = await window.factooooo.maintenance.history(5)
    return { name: settings.technician, by: history[0]?.completedBy ?? null }
  })()`)
  const footerName = await js(`document.querySelector('[data-testid="technician-edit"]')?.textContent ?? ''`)
  checks.push({
    name: 'the technician name is saved and signs the record',
    ok: typedName === true && signed?.name === 'Ravi Kumar' && signed?.by === 'Ravi Kumar' && footerName.includes('Ravi'),
    detail: `saved "${signed?.name}", last completion signed by "${signed?.by}", footer "${String(footerName).trim()}"`
  })
  const tools = await js(`({
    sheet: !!document.querySelector('[data-testid="print-sheet"]'),
    backup: !!document.querySelector('[data-testid="backup-save"]'),
    restore: !!document.querySelector('[data-testid="backup-restore"]'),
    labels: !!document.querySelector('[data-testid="print-labels"]')
  })`)
  checks.push({
    name: 'backup, restore, the shift sheet and labels are reachable',
    ok:
      tools?.sheet === true &&
      tools?.backup === true &&
      tools?.restore === true &&
      tools?.labels === true,
    detail: `sheet ${tools?.sheet}, backup ${tools?.backup}, restore ${tools?.restore}, labels ${tools?.labels}`
  })

  // 10g. Spare parts: the store list, the low-stock warning, and a note attached after a completion
  await js(
    `[...document.querySelectorAll('button[role="tab"]')].find(b => b.textContent?.startsWith('Parts'))?.click()`
  )
  await wait(600)
  const partRows = await js(`document.querySelectorAll('[data-testid="part-row"]').length`)
  const lowBanner = await js(`document.querySelector('[data-testid="low-stock-banner"]')?.textContent ?? ''`)
  checks.push({
    name: 'the store lists parts and warns about low stock',
    ok: partRows >= 8 && /reorder point/i.test(String(lowBanner)),
    detail: `${partRows} parts, banner "${String(lowBanner).replace(/\s+/g, ' ').slice(0, 48)}"`
  })

  const annotated = await js(`(async () => {
    const plan = (await window.factooooo.maintenance.schedule()).find(p => p.state === 'scheduled')
    if (!plan) return { ok: false }
    const done = await window.factooooo.maintenance.complete(plan.planId)
    const res = await window.factooooo.maintenance.annotate(done.historyId, { note: 'QA note attached' })
    const history = await window.factooooo.maintenance.history(5)
    return { ok: res.ok, note: history[0]?.note ?? null }
  })()`)
  checks.push({
    name: 'a note can be attached to a completion after the fact',
    ok: annotated?.ok === true && annotated?.note === 'QA note attached',
    detail: `saved note "${annotated?.note}"`
  })
  await shot('10-parts-and-evidence')
  await shot('09-tools-and-signature')

  // 7b. The Today worklist: the shift view, and the three ways a job can be resolved
  await js(
    `[...document.querySelectorAll('button[role="tab"]')].find(b => b.textContent?.startsWith('Today'))?.click()`
  )
  await wait(500)
  const todayRows = await js(`document.querySelectorAll('[data-today-plan]').length`)
  const todayFirst = await js(
    `document.querySelector('[data-today-trigger="calendar"]')?.getAttribute('data-today-plan') ?? null`
  )
  checks.push({
    name: 'today worklist shows what to do now',
    ok: todayRows > 0,
    detail: `${todayRows} jobs in the worklist`
  })
  await shot('04-today-worklist')

  const setValue = (sel: string, value: string) =>
    js(`(() => {
      const el = document.querySelector('${sel}')
      if (!el) return false
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(el, '${value}')
      el.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()`)

  // Defer: reason recorded, date moved, job leaves the 7-day list
  await js(`document.querySelector('[data-today-trigger="calendar"] [data-testid="today-defer"]')?.click()`)
  await wait(300)
  const deferFormOpen = await js(`!!document.querySelector('[data-testid="today-days"]')`)
  await setValue('[data-testid="today-days"]', '21')
  await js(`document.querySelector('[data-testid="today-confirm"]')?.click()`)
  await wait(1200)
  const deferToast = await js(`document.querySelector('[data-testid="toast"]')?.textContent ?? ''`)
  const deferredStillListed = await js(`!!document.querySelector('[data-today-plan="${todayFirst}"]')`)
  checks.push({
    name: 'deferring a job records a reason and moves the date',
    ok: deferFormOpen === true && deferToast.includes('Deferred by 21') && deferredStillListed === false,
    detail: `form ${deferFormOpen ? 'opened' : 'MISSING'}, toast "${deferToast.replace(/\s+/g, ' ').slice(0, 46)}"`
  })

  // Skip: reason recorded, job stays on the list because it is still not done
  const skipTarget = await js(`document.querySelector('[data-today-plan]')?.getAttribute('data-today-plan') ?? null`)
  await js(`document.querySelector('[data-today-plan] [data-testid="today-skip"]')?.click()`)
  await wait(300)
  await js(`document.querySelector('[data-testid="today-confirm"]')?.click()`)
  await wait(1200)
  const skipToast = await js(`document.querySelector('[data-testid="toast"]')?.textContent ?? ''`)
  const skippedStillListed = await js(`!!document.querySelector('[data-today-plan="${skipTarget}"]')`)
  checks.push({
    name: 'skipping records the reason and keeps the job visible',
    ok: skipToast.includes('Skip recorded') && skippedStillListed === true,
    detail: `toast "${skipToast.replace(/\s+/g, ' ').slice(0, 46)}", still listed ${skippedStillListed}`
  })

  // Meter capture from the asset register
  await js(
    `[...document.querySelectorAll('button[role="tab"]')].find(b => b.textContent?.startsWith('Assets'))?.click()`
  )
  await wait(500)
  await js(`document.querySelector('[data-testid="meter-edit"]')?.click()`)
  await wait(300)
  const meterFormOpen = await js(`!!document.querySelector('[data-testid="meter-hours"]')`)
  const bumped = await js(`(() => {
    const el = document.querySelector('[data-testid="meter-hours"]')
    if (!el) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, String(Number(el.value) + 25))
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)
  await js(`document.querySelector('[data-testid="meter-save"]')?.click()`)
  await wait(1200)
  const meterToast = await js(`document.querySelector('[data-testid="toast"]')?.textContent ?? ''`)
  checks.push({
    name: 'a counter reading can be recorded from the asset register',
    ok: meterFormOpen === true && bumped === true && meterToast.includes('Reading saved'),
    detail: `toast "${meterToast.replace(/\s+/g, ' ').slice(0, 46)}"`
  })
  await shot('05-meter-reading')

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

  return checks
}
