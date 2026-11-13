import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { existsSync, mkdirSync, rmSync, writeFileSync, statSync } from 'node:fs'
import { probeSqlite, type SqliteProbe } from './db/probe'
import { closeDb, getDb } from './db/database'
import { getSummary, getSchedule, getAssets, getHistory, completePlan, getToday, deferPlan, skipPlan, recordMeterReading, annotateCompletion } from './db/maintenance'
import { resetDemoData } from './db/seed'
import { answerGuideQuery, GUIDE_SUGGESTIONS } from './db/guides'
import { askDatabase, looksLikeDataQuestion, lookupEntities } from './db/ask'
import { intArg, optionalNumberArg, optionalStringArg, queryArg, reasonArg, stringArg } from './ipc/validate'
import { initLog, logEvent } from './lib/log'
import { runSelfTest } from './selftest'
import { runDogfood } from './dogfood'
import { currentTechnician, getSettings, setCurrentUser, setTechnician } from './db/settings'
import { looksLikeOurDatabase, restoreBackup, saveBackup, suggestedBackupName } from './lib/backup'
import { buildTodaySheet } from './reports/today-sheet'
import { buildLabelSheet } from './reports/labels'
import { monthlyReport } from './db/report'
import { deleteCategory, deleteMachine, deletePerson, saveCategory, saveMachine, savePerson } from './db/masterdata'
import { buildReportHtml, buildWorkbook } from './reports/report-export'
import { buildWorkOrderHtml } from './reports/work-order'
import { isOwnPhoto, photosDir, storePhoto } from './lib/photos'
import { listParts, partsForPlan } from './db/parts'
import {
  dashboard,
  deleteTask,
  getTask,
  listCategories,
  listMachines,
  listTasks,
  listTechnicians,
  saveTask,
  statusByMachine,
  type TaskFilter,
  machineHistory
} from './db/tasks'
import { search } from './db/search'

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
      stage: 'Maintenance Management',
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

  ipcMain.handle('maintenance:complete', (_e, planId: number, extras?: unknown) => {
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

    const raw = (extras ?? {}) as {
      note?: unknown
      photoPath?: unknown
      parts?: unknown
    }
    const note = raw.note === undefined || raw.note === null ? null : stringArg(raw.note, 'note', 500)
    let photoPath: string | null = null
    if (raw.photoPath) {
      const candidate = stringArg(raw.photoPath, 'photoPath', 500)
      // Only a photo we stored ourselves may be attached; anything else could be any file on disk.
      if (!isOwnPhoto(dataDir(), candidate)) {
        return { ok: false, planId: id, completedAt: '', nextDue: '', onTime: false, error: 'That photo is not one the app stored.' }
      }
      photoPath = candidate
    }

    const parts = Array.isArray(raw.parts)
      ? (raw.parts as { partId: unknown; qty: unknown }[]).map((use) => ({
          partId: intArg(use.partId, 'partId', { min: 1 }),
          qty: Number(use.qty)
        }))
      : []

    const result = completePlan(db(), id, currentTechnician(db()), { note, photoPath, parts })
    if (result.ok) recentlyCompleted.set(id, Date.now())
    return result
  })
  ipcMain.handle('maintenance:today', (_e, horizonDays?: number) =>
    getToday(db(), horizonDays === undefined ? 7 : intArg(horizonDays, 'horizonDays', { min: 1, max: 90 }))
  )
  ipcMain.handle('maintenance:defer', (_e, planId: number, days: number, reason: string) =>
    deferPlan(db(), intArg(planId, 'planId', { min: 1 }), intArg(days, 'days', { min: 1, max: 365 }), reasonArg(reason), currentTechnician(db()))
  )
  ipcMain.handle('maintenance:skip', (_e, planId: number, reason: string) =>
    skipPlan(db(), intArg(planId, 'planId', { min: 1 }), reasonArg(reason), currentTechnician(db()))
  )
  ipcMain.handle('maintenance:meter', (_e, assetId: number, hours: number | null, cycles: number | null) =>
    recordMeterReading(
      db(),
      intArg(assetId, 'assetId', { min: 1 }),
      optionalNumberArg(hours, 'hours', 1_000_000),
      optionalNumberArg(cycles, 'cycles', 1_000_000_000),
      currentTechnician(db())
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

  /* ------------------------------------------------------- settings, backup, printing */

  ipcMain.handle('settings:get', () => getSettings(db()))
  ipcMain.handle('settings:set-user', (_e, id: number) => setCurrentUser(db(), intArg(id, 'id', { min: 1 })))
  ipcMain.handle('settings:set-technician', (_e, name: string) =>
    setTechnician(db(), stringArg(name, 'technician', 60))
  )

  /**
   * Where the data actually is. A user who cannot find their database cannot back it up, and telling
   * them "in the app" is not an answer when the app is a single portable file they may move.
   */
  ipcMain.handle('data:location', () => {
    const dir = dataDir()
    const dbFile = join(dir, 'factooooo.db')
    let bytes = 0
    try {
      bytes = statSync(dbFile).size
    } catch {
      bytes = 0
    }
    return { dir, db: dbFile, bytes }
  })

  ipcMain.handle('data:backup', async () => {
    const choice = await dialog.showSaveDialog(mainWindow!, {
      title: 'Save a copy of your data',
      defaultPath: join(app.getPath('documents'), suggestedBackupName()),
      filters: [{ name: 'Factooooo backup', extensions: ['db'] }]
    })
    if (choice.canceled || !choice.filePath) return { ok: false, cancelled: true }

    // Checkpoint first: without it the copy can miss anything still sitting in the write-ahead log.
    const result = saveBackup(dataDir(), choice.filePath, () => {
      db().exec('PRAGMA wal_checkpoint(TRUNCATE)')
    })
    logEvent(result.ok ? 'info' : 'error', 'backup', {
      path: choice.filePath,
      bytes: result.bytes,
      error: result.error
    })
    return result
  })

  ipcMain.handle('data:restore', async () => {
    const choice = await dialog.showOpenDialog(mainWindow!, {
      title: 'Restore from a backup',
      properties: ['openFile'],
      filters: [{ name: 'Factooooo backup', extensions: ['db'] }]
    })
    if (choice.canceled || !choice.filePaths[0]) return { ok: false, cancelled: true }

    const source = choice.filePaths[0]
    if (!looksLikeOurDatabase(source)) {
      return { ok: false, error: 'That file is not a Factooooo backup.' }
    }

    // The live file must be released before it is replaced, or the copy lands on a locked file.
    closeDb()
    const result = restoreBackup(dataDir(), source)
    logEvent(result.ok ? 'info' : 'error', 'restore', { source, error: result.error })

    if (!result.ok) return { ok: false, error: result.error }

    // A restart is the honest way to be certain nothing in memory belongs to the previous database.
    app.relaunch()
    setTimeout(() => app.exit(0), 300)
    return { ok: true, path: result.previousCopy }
  })

  ipcMain.handle('maintenance:annotate', (_e, historyId: number, detail?: unknown) => {
    const raw = (detail ?? {}) as { note?: unknown; photoPath?: unknown; parts?: unknown }
    const note = raw.note === undefined || raw.note === null ? null : stringArg(raw.note, 'note', 500)
    let photoPath: string | null = null
    if (raw.photoPath) {
      const candidate = stringArg(raw.photoPath, 'photoPath', 500)
      if (!isOwnPhoto(dataDir(), candidate)) {
        return { ok: false, error: 'That photo is not one the app stored.', warnings: [] }
      }
      photoPath = candidate
    }
    const parts = Array.isArray(raw.parts)
      ? (raw.parts as { partId: unknown; qty: unknown }[]).map((use) => ({
          partId: intArg(use.partId, 'partId', { min: 1 }),
          qty: Number(use.qty)
        }))
      : []
    return annotateCompletion(
      db(),
      intArg(historyId, 'historyId', { min: 1 }),
      { note, photoPath, parts },
      currentTechnician(db())
    )
  })

  /* ------------------------------------------------------- work orders */

  ipcMain.handle('tasks:dashboard', () => dashboard(db()))
  ipcMain.handle('tasks:list', (_e, filter?: unknown) => {
    const raw = (filter ?? {}) as Record<string, unknown>
    const clean: TaskFilter = {
      status: optionalStringArg(raw.status, 'status', 20),
      technicianId: raw.technicianId === undefined || raw.technicianId === null ? null : intArg(raw.technicianId, 'technicianId', { min: 1 }),
      machineId: raw.machineId === undefined || raw.machineId === null ? null : intArg(raw.machineId, 'machineId', { min: 1 }),
      from: optionalStringArg(raw.from, 'from', 10),
      to: optionalStringArg(raw.to, 'to', 10),
      query: optionalStringArg(raw.query, 'query', 80)
    }
    return listTasks(db(), clean)
  })
  ipcMain.handle('tasks:get', (_e, id: number) => getTask(db(), intArg(id, 'id', { min: 1 })))
  ipcMain.handle('tasks:save', (_e, input: unknown) => {
    const raw = (input ?? {}) as Record<string, unknown>
    return saveTask(db(), {
      id: raw.id === undefined || raw.id === null ? undefined : intArg(raw.id, 'id', { min: 1 }),
      // A missing machine is an ordinary user mistake; let the domain layer answer in plain words
      // instead of the IPC validator throwing a protocol-sounding error at the user.
      machineId: raw.machineId === undefined || raw.machineId === null || Number(raw.machineId) === 0
        ? 0
        : intArg(raw.machineId, 'machineId', { min: 1 }),
      categoryId: raw.categoryId === undefined || raw.categoryId === null ? null : intArg(raw.categoryId, 'categoryId', { min: 1 }),
      technicianId:
        raw.technicianId === undefined || raw.technicianId === null ? null : intArg(raw.technicianId, 'technicianId', { min: 1 }),
      title: stringArg(raw.title, 'title', 160),
      description: optionalStringArg(raw.description, 'description', 2000),
      plannedStart: stringArg(raw.plannedStart, 'plannedStart', 10),
      plannedEnd: stringArg(raw.plannedEnd, 'plannedEnd', 10),
      actualStart: optionalStringArg(raw.actualStart, 'actualStart', 10),
      actualEnd: optionalStringArg(raw.actualEnd, 'actualEnd', 10),
      priority: stringArg(raw.priority, 'priority', 10) as never,
      status: stringArg(raw.status, 'status', 20) as never,
      progress: Number(raw.progress ?? 0),
      remarks: optionalStringArg(raw.remarks, 'remarks', 1000),
      delayReason: optionalStringArg(raw.delayReason, 'delayReason', 500),
      photoPath: (() => {
        if (!raw.photoPath) return null
        const candidate = stringArg(raw.photoPath, 'photoPath', 500)
        if (!isOwnPhoto(dataDir(), candidate)) throw new Error('That photo is not one the app stored.')
        return candidate
      })(),
      parts: Array.isArray(raw.parts)
        ? (raw.parts as { partId: unknown; qty: unknown }[])
            .map((p) => ({ partId: intArg(p.partId, 'partId', { min: 1 }), qty: Number(p.qty) }))
            .filter((p) => Number.isFinite(p.qty) && p.qty > 0)
        : undefined
    })
  })
  ipcMain.handle('tasks:remove', (_e, id: number) => deleteTask(db(), intArg(id, 'id', { min: 1 })))
  ipcMain.handle('tasks:machines', () => listMachines(db()))
  ipcMain.handle('search:query', (_e, query: string) => search(db(), stringArg(query, 'query', 200)))

  ipcMain.handle('tasks:machine-history', (_e, machineId: number) =>
    machineHistory(db(), intArg(machineId, 'machineId', { min: 1 }))
  )

  ipcMain.handle('tasks:technicians', () => listTechnicians(db()))
  ipcMain.handle('tasks:categories', () => listCategories(db()))
  ipcMain.handle('tasks:by-machine', () => statusByMachine(db()))

  ipcMain.handle('master:save', (_e, entity: string, input: unknown) => {
    const raw = (input ?? {}) as Record<string, unknown>
    const id = raw.id === undefined || raw.id === null ? undefined : intArg(raw.id, 'id', { min: 1 })
    if (entity === 'machine') {
      return saveMachine(db(), {
        id,
        code: stringArg(raw.code, 'code', 20),
        name: stringArg(raw.name, 'name', 80),
        line: stringArg(raw.line, 'line', 40),
        location: optionalStringArg(raw.location, 'location', 60),
        criticality: optionalStringArg(raw.criticality, 'criticality', 12) ?? 'medium'
      })
    }
    if (entity === 'person') {
      return savePerson(db(), {
        id,
        name: stringArg(raw.name, 'name', 80),
        role: optionalStringArg(raw.role, 'role', 12) ?? 'technician',
        active: raw.active !== false
      })
    }
    if (entity === 'category') {
      return saveCategory(db(), {
        id,
        name: stringArg(raw.name, 'name', 60),
        colour: optionalStringArg(raw.colour, 'colour', 9) ?? '#64748b'
      })
    }
    return { ok: false, error: 'Unknown list' }
  })

  ipcMain.handle('master:remove', (_e, entity: string, id: number) => {
    const target = intArg(id, 'id', { min: 1 })
    if (entity === 'machine') return deleteMachine(db(), target)
    if (entity === 'person') return deletePerson(db(), target)
    if (entity === 'category') return deleteCategory(db(), target)
    return { ok: false, error: 'Unknown list' }
  })

  ipcMain.handle('report:month', (_e, year: number, month: number) =>
    monthlyReport(db(), intArg(year, 'year', { min: 2000, max: 2100 }), intArg(month, 'month', { min: 0, max: 11 }))
  )

  ipcMain.handle('report:work-order', async (_e, taskId: number, targetPath?: string) => {
    const id = intArg(taskId, 'taskId', { min: 1 })
    const task = getTask(db(), id)
    if (!task) return { ok: false, error: 'That task no longer exists.' }

    let target = typeof targetPath === 'string' && targetPath.length > 0 ? targetPath : null
    if (!target) {
      const choice = await dialog.showSaveDialog(mainWindow!, {
        title: 'Save the work order',
        defaultPath: join(app.getPath('documents'), `work-order-${task.machineCode}-${id}.pdf`),
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      })
      if (choice.canceled || !choice.filePath) return { ok: false, cancelled: true }
      target = choice.filePath
    }

    const printer = new BrowserWindow({ show: false, width: 900, height: 1200 })
    try {
      await printer.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(buildWorkOrderHtml(task, currentTechnician(db())))}`
      )
      const pdf = await printer.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })
      writeFileSync(target, pdf)
      logEvent('info', 'work order printed', { taskId: id, path: target, bytes: pdf.length })
      if (!targetPath) await shell.openPath(target)
      return { ok: true, path: target, bytes: pdf.length }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    } finally {
      printer.destroy()
    }
  })

  ipcMain.handle('report:export', async (_e, kind: string, targetPath?: string) => {
    const report = monthlyReport(db(), new Date().getUTCFullYear(), new Date().getUTCMonth())
    const month = monthlyReport(db(), report.year, report.month)
    const technician = currentTechnician(db())
    const isExcel = kind === 'excel'
    const suggested = `maintenance-report-${month.year}-${String(month.month + 1).padStart(2, '0')}.${isExcel ? 'xlsx' : 'pdf'}`

    let target = typeof targetPath === 'string' && targetPath.length > 0 ? targetPath : null
    if (!target) {
      const choice = await dialog.showSaveDialog(mainWindow!, {
        title: isExcel ? 'Save the report as a spreadsheet' : 'Save the report as a PDF',
        defaultPath: join(app.getPath('documents'), suggested),
        filters: [isExcel ? { name: 'Excel workbook', extensions: ['xlsx'] } : { name: 'PDF', extensions: ['pdf'] }]
      })
      if (choice.canceled || !choice.filePath) return { ok: false, cancelled: true }
      target = choice.filePath
    }

    try {
      if (isExcel) {
        const buffer = await buildWorkbook(month, technician)
        writeFileSync(target, buffer)
        logEvent('info', 'report exported', { kind: 'excel', path: target, bytes: buffer.length })
        if (!targetPath) await shell.openPath(target)
        return { ok: true, path: target, bytes: buffer.length }
      }

      const html = buildReportHtml(month, technician)
      const printer = new BrowserWindow({ show: false, width: 900, height: 1200 })
      try {
        await printer.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
        const pdf = await printer.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })
        writeFileSync(target, pdf)
        logEvent('info', 'report exported', { kind: 'pdf', path: target, bytes: pdf.length })
        if (!targetPath) await shell.openPath(target)
        return { ok: true, path: target, bytes: pdf.length }
      } finally {
        printer.destroy()
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logEvent('error', 'report export failed', { kind, error: message })
      return { ok: false, error: message }
    }
  })

  ipcMain.handle('parts:list', () => listParts(db()))
  ipcMain.handle('maintenance:plan-parts', (_e, planId: number) =>
    partsForPlan(db(), intArg(planId, 'planId', { min: 1 }))
  )

  ipcMain.handle('photos:pick', async () => {
    const choice = await dialog.showOpenDialog(mainWindow!, {
      title: 'Attach a photo',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'bmp'] }]
    })
    if (choice.canceled || !choice.filePaths[0]) return { ok: false, cancelled: true }
    const stored = storePhoto(dataDir(), choice.filePaths[0])
    logEvent(stored.ok ? 'info' : 'error', 'photo attached', { from: choice.filePaths[0], error: stored.error })
    return stored.ok ? { ok: true, path: stored.path } : { ok: false, error: stored.error }
  })

  ipcMain.handle('photos:open', async (_e, path: string) => {
    const candidate = stringArg(path, 'path', 500)
    if (!isOwnPhoto(dataDir(), candidate)) return { ok: false, error: 'That photo is outside the app folders.' }
    const error = await shell.openPath(candidate)
    return error ? { ok: false, error } : { ok: true }
  })

  ipcMain.handle('report:labels', async () => {
    const html = buildLabelSheet(getAssets(db()))
    const choice = await dialog.showSaveDialog(mainWindow!, {
      title: 'Save machine labels',
      defaultPath: join(app.getPath('documents'), 'machine-labels.pdf'),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (choice.canceled || !choice.filePath) return { ok: false, cancelled: true }

    const printer = new BrowserWindow({ show: false, width: 900, height: 1200 })
    try {
      await printer.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
      const pdf = await printer.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })
      writeFileSync(choice.filePath, pdf)
      await shell.openPath(choice.filePath)
      return { ok: true, path: choice.filePath, bytes: pdf.length }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    } finally {
      printer.destroy()
    }
  })

  ipcMain.handle('report:today-sheet', async () => {
    const summary = getSummary(db())
    const rows = getToday(db(), 7)
    const html = buildTodaySheet({
      rows,
      summary,
      technician: currentTechnician(db()),
      horizon: 7
    })

    const choice = await dialog.showSaveDialog(mainWindow!, {
      title: "Save the shift sheet",
      defaultPath: join(app.getPath('documents'), `shift-sheet-${summary.today}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (choice.canceled || !choice.filePath) return { ok: false, cancelled: true }

    const printer = new BrowserWindow({ show: false, width: 900, height: 1200 })
    try {
      await printer.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
      const pdf = await printer.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })
      writeFileSync(choice.filePath, pdf)
      logEvent('info', 'shift sheet written', { path: choice.filePath, bytes: pdf.length })
      await shell.openPath(choice.filePath)
      return { ok: true, path: choice.filePath, bytes: pdf.length }
    } catch (err) {
      logEvent('error', 'shift sheet failed', { error: err instanceof Error ? err.message : String(err) })
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    } finally {
      printer.destroy()
    }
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
          let skipped = 0
          for (const c of checks) {
            if (c.skipped) {
              skipped++
              console.log(`[selftest] SKIP  ${c.name} — ${c.detail}`)
              continue
            }
            if (!c.ok) failed++
            console.log(`[selftest] ${c.ok ? 'PASS' : 'FAIL'}  ${c.name} — ${c.detail}`)
          }
          const ran = checks.length - skipped
          console.log(
            `[selftest] ${ran - failed}/${ran} checks passed` + (skipped > 0 ? `, ${skipped} skipped` : '')
          )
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
