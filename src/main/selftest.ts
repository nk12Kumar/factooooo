import { BrowserWindow } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'

interface Check {
  name: string
  ok: boolean
  detail: string
}

/**
 * Automated UI self-test. Driven by `electron . --selftest=<outDir>`.
 * Exercises the real renderer: sidebar collapse, all 12 routes, window-control IPC,
 * and captures one screenshot per stage-critical screen.
 * Prints a machine-readable PASS/FAIL list that the build pipeline checks.
 */
export async function runSelfTest(win: BrowserWindow, outDir: string): Promise<Check[]> {
  const checks: Check[] = []
  mkdirSync(outDir, { recursive: true })

  const shot = async (name: string) => {
    const img = await win.webContents.capturePage()
    writeFileSync(`${outDir}/${name}.png`, img.toPNG())
  }

  const js = (code: string) => win.webContents.executeJavaScript(code, true)

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

  // 1. Renderer mounted
  const title = await js('document.title')
  const hasSidebar = await js(`!!document.querySelector('aside')`)
  const navCount = await js(`document.querySelectorAll('aside a').length`)
  checks.push({ name: 'renderer mounted', ok: hasSidebar === true, detail: `title="${title}"` })
  checks.push({ name: '12 module routes registered', ok: navCount === 12, detail: `${navCount} nav links` })

  // 2. IPC bridge from the renderer's own context
  const ipc = await js(`(async () => {
    const info = await window.factooooo.system.info()
    return { electron: info.runtime.electron, node: info.runtime.node, sqlite: info.storage.sqlite.available, v: info.storage.sqlite.version }
  })()`)
  checks.push({
    name: 'preload IPC bridge',
    ok: ipc?.electron === process.versions.electron,
    detail: `electron ${ipc?.electron}, node ${ipc?.node}`
  })
  checks.push({
    name: 'sqlite reachable from renderer via IPC',
    ok: ipc?.sqlite === true,
    detail: `node:sqlite ${ipc?.v}`
  })

  // 3. System check panel rendered real values
  const sqliteRow = await js(
    `(() => { const rows=[...document.querySelectorAll('section')].find(s=>s.textContent.includes('SQLite engine')); return rows ? rows.textContent.includes('node:sqlite') : false })()`
  )
  checks.push({ name: 'system check shows live sqlite row', ok: sqliteRow === true, detail: String(sqliteRow) })

  await shot('01-overview')

  // 4. Sidebar collapse
  const before = await js(`document.querySelector('aside').getBoundingClientRect().width`)
  await js(`[...document.querySelectorAll('aside button')].pop().click()`)
  await wait(420)
  const after = await js(`document.querySelector('aside').getBoundingClientRect().width`)
  checks.push({ name: 'sidebar collapses', ok: after < before - 100, detail: `${before}px → ${after}px` })
  await shot('02-sidebar-collapsed')
  await js(`[...document.querySelectorAll('aside button')].pop().click()`)
  await wait(420)
  const restored = await js(`document.querySelector('aside').getBoundingClientRect().width`)
  checks.push({ name: 'sidebar restores', ok: Math.abs(restored - before) < 2, detail: `${restored}px` })

  // 5. Hash routing to every module
  const routes = [
    ['scada', '#/scada'],
    ['production', '#/production'],
    ['maintenance', '#/maintenance'],
    ['energy', '#/energy'],
    ['quality', '#/quality'],
    ['inventory', '#/inventory'],
    ['alarms', '#/alarms'],
    ['assistant', '#/assistant'],
    ['reports', '#/reports'],
    ['twin', '#/twin'],
    ['settings', '#/settings']
  ]
  const failed: string[] = []
  for (const [name, hash] of routes) {
    await js(`location.hash = '${hash}'`)
    await wait(160)
    const h1 = await js(`document.querySelector('main h1')?.textContent ?? ''`)
    if (!h1 || h1.length < 4) failed.push(name)
    if (name === 'scada' || name === 'alarms') await shot(`03-${name}`)
  }
  checks.push({
    name: 'all 11 secondary routes render',
    ok: failed.length === 0,
    detail: failed.length ? `failed: ${failed.join(', ')}` : '11/11 rendered an h1'
  })

  // 6. Window control IPC round-trip
  const maxState = await js(`window.factooooo.win.isMaximized()`)
  checks.push({ name: 'window IPC round-trip', ok: typeof maxState === 'boolean', detail: `isMaximized=${maxState}` })

  await js(`location.hash = '#/'`)
  await wait(200)
  await shot('04-overview-final')

  return checks
}
