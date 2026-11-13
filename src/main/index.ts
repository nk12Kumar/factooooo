import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { probeSqlite, type SqliteProbe } from './db/probe'
import { getDb } from './db/database'
import { getSummary, getSchedule, getAssets, getHistory, completePlan, getToday, deferPlan, skipPlan, recordMeterReading } from './db/maintenance'
import { resetDemoData } from './db/seed'
import { answerGuideQuery, GUIDE_SUGGESTIONS } from './db/guides'
import { askDatabase, looksLikeDataQuestion, lookupEntities } from './db/ask'
import { intArg, optionalNumberArg, optionalStringArg, queryArg, reasonArg, stringArg } from './ipc/validate'
import { initLog, logEvent } from './lib/log'
import { runSelfTest } from './selftest'
import { runDogfood } from './dogfood'

const isDev = !app.isPackaged

/**
 * Test/verification mode (`--screenshot=` or `--selftest=`) never participates in the
 * single-instance guard: automation runs must not be silently swallowed by a running
 * production instance, and must not steal that instance's lock.
 */
const shotArg = process.argv.find((a) => a.startsWith('--screenshot='))
const shotPath = shotArg ? shotArg.split('=')[1] : null
const selfTestArg = process.argv.find((a) => a.startsWith('--selftest='))
const selfTestDir = selfTestArg ? selfTestArg.split('=')[1] : null
const dogfoodArg = process.argv.find((a) => a.startsWith('--dogfood='))
const dogfoodDir = dogfoodArg ? dogfoodArg.split('=')[1] : null
const testMode = Boolean(shotPath || selfTestDir || dogfoodDir)
const timingMode = process.argv.includes('--timing')

// Startup is measured rather than guessed: every phase records its offset from process start, and a
// `--timing` run prints the breakdown and exits so a regression shows up as a number.
const bootT0 = performance.now()
const bootTimings: Record<string, number> = {}
const sinceBoot = () => Math.round(performance.now() - bootT0)

// Windows spends time deciding whether an occluded window needs painting; this app is opened to be
// looked at, so that check is pure startup cost.
if (process.platform === 'win32') app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')

const gotLock = testMode || timingMode ? true : app.requestSingleInstanceLock()

function hardExit(code: number) {
  app.exit(code)
  // Safety net: never leave orphaned helper processes behind after an automated run.
  setTimeout(() => process.exit(code), 800)
}

let mainWindow: BrowserWindow | null = null
let sqliteProbe: SqliteProbe = { available: false, error: 'not probed yet' }
const bootedAt = new Date().toISOString()

let cachedDataDir: string | null = null

function dataDir(): string {
  if (cachedDataDir) return cachedDataDir

  // Automated runs get a throwaway database. A self-test that writes completions, deferrals and
  // meter readings into the user's real database is a test that destroys their records — and every
  // run must also start from the same seeded plant, or the checks depend on what ran before.
  if (testMode) {
    const base = selfTestDir ?? join(app.getAppPath(), '.screenshot-data')
    const dir = join(base, 'test-data')
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    cachedDataDir = dir
    return dir
  }

  // Dev: <project>/data
  // Installed: %APPDATA%/Factooooo/data
  // Portable exe: a Factooooo-Data folder beside the .exe, so a USB stick carries its own data
  const portableDir = process.env['PORTABLE_EXECUTABLE_DIR']
  const dir = isDev
    ? join(app.getAppPath(), 'data')
    : portableDir
      ? join(portableDir, 'Factooooo-Data')
      : join(app.getPath('userData'), 'data')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  cachedDataDir = dir
  return dir
}

function systemInfo() {
  return {
    app: {
      name: 'Factooooo',
      version: app.getVersion(),
      stage: 'Planned Maintenance',
      isDev,
      bootedAt
    },
    runtime: {
      electron: process.versions.electron,
      node: process.versions.node,
      chrome: process.versions.chrome,
      v8: process.versions.v8,
      platform: `${process.platform} ${process.arch}`,
      osRelease: process.getSystemVersion?.() ?? ''
    },
    storage: {
      dataDir: dataDir(),
      sqlite: sqliteProbe
    },
    connectivity: {
      drivers: [
        { id: 'sim', label: 'Simulated source', state: 'active' as const },
        { id: 'csv', label: 'CSV / Excel import', state: 'planned' as const },
        { id: 'opcua', label: 'OPC UA', state: 'planned' as const },
        { id: 'mqtt', label: 'MQTT', state: 'planned' as const },
        { id: 's7', label: 'Siemens S7', state: 'planned' as const }
      ]
    }
  }
}

function registerIpc() {
  const db = () => getDb(dataDir())

  ipcMain.handle('maintenance:summary', () => getSummary(db()))
  ipcMain.handle('maintenance:schedule', () => getSchedule(db()))
  ipcMain.handle('maintenance:assets', () => getAssets(db()))
  ipcMain.handle('maintenance:history', (_e, limit?: number) =>
    getHistory(db(), limit === undefined ? 40 : intArg(limit, 'limit', { min: 1, max: 500 }))
  )
  // One completion per job per burst of clicks. The renderer disables the button, but three clicks
  // dispatched in the same tick all see the pre-disable state — which wrote three history rows and
  // rolled the schedule forward three intervals for one job. A boundary guard is the only reliable fix.
  const recentlyCompleted = new Map<number, number>()

  ipcMain.handle('maintenance:complete', (_e, planId: number) => {
    const id = intArg(planId, 'planId', { min: 1 })
    const last = recentlyCompleted.get(id) ?? 0
    if (Date.now() - last < 2000) {
      return {
        ok: false,
        planId: id,
        completedAt: '',
        nextDue: '',
        onTime: false,
        error: 'Already recorded — this job was just completed'
      }
    }
    const result = completePlan(db(), id, 'Operator')
    if (result.ok) recentlyCompleted.set(id, Date.now())
    return result
  })
  ipcMain.handle('maintenance:today', (_e, horizonDays?: number) =>
    getToday(db(), horizonDays === undefined ? 7 : intArg(horizonDays, 'horizonDays', { min: 1, max: 90 }))
  )
  ipcMain.handle('maintenance:defer', (_e, planId: number, days: number, reason: string) =>
    deferPlan(db(), intArg(planId, 'planId', { min: 1 }), intArg(days, 'days', { min: 1, max: 365 }), reasonArg(reason), 'Operator')
  )
  ipcMain.handle('maintenance:skip', (_e, planId: number, reason: string) =>
    skipPlan(db(), intArg(planId, 'planId', { min: 1 }), reasonArg(reason), 'Operator')
  )
  ipcMain.handle('maintenance:meter', (_e, assetId: number, hours: number | null, cycles: number | null) =>
    recordMeterReading(
      db(),
      intArg(assetId, 'assetId', { min: 1 }),
      optionalNumberArg(hours, 'hours', 1_000_000),
      optionalNumberArg(cycles, 'cycles', 1_000_000_000),
      'Operator'
    )
  )
  ipcMain.handle('maintenance:reset-demo', () => {
    resetDemoData(db())
    return { ok: true }
  })

  ipcMain.handle('assistant:search', (_e, query: string, assetTag?: string) => {
    const q = queryArg(query)
    const scope = optionalStringArg(assetTag, 'assetTag', 20)
    const guide = answerGuideQuery(db(), q, scope)
    // A records question that the data engine can answer should not also dump loosely-matched
    // guide sections underneath the numbers — that reads as noise, not help.
    if (looksLikeDataQuestion(q) && askDatabase(db(), q, scope).kind === 'data') {
      return { ...guide, matches: [] }
    }
    return guide
  })
  ipcMain.handle('assistant:ask', (_e, query: string, assetTag?: string) =>
    askDatabase(db(), queryArg(query), optionalStringArg(assetTag, 'assetTag', 20))
  )
  ipcMain.handle('assistant:suggestions', () => GUIDE_SUGGESTIONS)
  ipcMain.handle('assistant:lookup', (_e, query: string) => lookupEntities(db(), stringArg(query, 'query', 120)))

  ipcMain.handle('system:info', () => systemInfo())
  ipcMain.handle('system:first-paint', () => {
    bootTimings['renderer-first-paint'] = sinceBoot()
    logEvent('info', 'workspace painted', { ...bootTimings })
    if (timingMode) {
      console.log(`[timing] ${JSON.stringify(bootTimings)}`)
      app.exit(0)
      setTimeout(() => process.exit(0), 800)
    }
    return { ok: true }
  })
  ipcMain.handle('system:report-error', (_e, message: string) => {
    logEvent('error', 'renderer error reported', { detail: stringArg(message, 'message', 4000) })
    return { ok: true }
  })
  ipcMain.handle('system:reprobe', async () => {
    sqliteProbe = probeSqlite(dataDir())
    return systemInfo()
  })
  ipcMain.handle('window:minimize', () => mainWindow?.minimize())
  ipcMain.handle('window:toggle-maximize', () => {
    if (!mainWindow) return false
    if (mainWindow.isMaximized()) mainWindow.unmaximize()
    else mainWindow.maximize()
    return mainWindow.isMaximized()
  })
  ipcMain.handle('window:close', () => mainWindow?.close())
  ipcMain.handle('window:is-maximized', () => mainWindow?.isMaximized() ?? false)
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1560,
    height: 960,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    frame: false,
    backgroundColor: '#0B0F12',
    title: 'Factooooo',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.once('ready-to-show', () => {
    bootTimings['window-ready'] = sinceBoot()
    mainWindow?.show()
  })

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:state', true))
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:state', false))

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  if (dogfoodDir) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const findings = await runDogfood(mainWindow!, dogfoodDir)
          console.log(`[dogfood] complete: ${findings.length} findings`)
        } catch (err) {
          console.error('[dogfood] crashed', err)
        }
        app.exit(0)
        setTimeout(() => process.exit(0), 800)
      }, 1800)
    })
  }

  if (selfTestDir) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        let failed = 0
        try {
          const checks = await runSelfTest(mainWindow!, selfTestDir)
          for (const c of checks) {
            if (!c.ok) failed++
            console.log(`[selftest] ${c.ok ? 'PASS' : 'FAIL'}  ${c.name} — ${c.detail}`)
          }
          console.log(`[selftest] ${checks.length - failed}/${checks.length} checks passed`)
        } catch (err) {
          failed++
          console.error('[selftest] crashed', err)
        }
        app.exit(failed === 0 ? 0 : 1)
        setTimeout(() => process.exit(failed === 0 ? 0 : 1), 800)
      }, 1800)
    })
  }

  if (shotPath) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const img = await mainWindow!.webContents.capturePage()
          writeFileSync(shotPath, img.toPNG())
          console.log(`[screenshot] written to ${shotPath}`)
        } catch (err) {
          console.error('[screenshot] failed', err)
        }
        app.exit(0)
        setTimeout(() => process.exit(0), 800)
      }, 2500)
    })
  }
}

if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    bootTimings['app-ready'] = sinceBoot()
    const dir = dataDir()
    const logFile = initLog(dir)
    registerIpc()
    // The window is created before the database is touched, so the renderer can start painting while
    // this process opens SQLite and seeds it.
    createWindow()
    bootTimings['window-created'] = sinceBoot()

    logEvent('info', 'application starting', {
      version: app.getVersion(),
      packaged: app.isPackaged,
      dataDir: dir,
      logFile,
      portable: Boolean(process.env['PORTABLE_EXECUTABLE_DIR'])
    })
    sqliteProbe = probeSqlite(dir)
    bootTimings['db-probe'] = sinceBoot()
    if (!sqliteProbe.available) logEvent('error', 'sqlite probe failed', { error: sqliteProbe.error })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
