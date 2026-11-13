import { contextBridge, ipcRenderer } from 'electron'
import type { FactoooooApi } from '../shared/types'

const api: FactoooooApi = {
  system: {
    info: () => ipcRenderer.invoke('system:info'),
    reprobe: () => ipcRenderer.invoke('system:reprobe'),
    firstPaint: () => ipcRenderer.invoke('system:first-paint'),
    reportError: (message: string) => ipcRenderer.invoke('system:report-error', message)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    setTechnician: (name: string) => ipcRenderer.invoke('settings:set-technician', name),
    setUser: (id: number) => ipcRenderer.invoke('settings:set-user', id)
  },
  search: {
    query: (query: string) => ipcRenderer.invoke('search:query', query)
  },
  data: {
    backup: () => ipcRenderer.invoke('data:backup'),
    restore: () => ipcRenderer.invoke('data:restore'),
    location: () => ipcRenderer.invoke('data:location')
  },
  report: {
    todaySheet: () => ipcRenderer.invoke('report:today-sheet'),
    labels: () => ipcRenderer.invoke('report:labels'),
    month: (year: number, month: number) => ipcRenderer.invoke('report:month', year, month),
    export: (kind: 'pdf' | 'excel', targetPath?: string) =>
      ipcRenderer.invoke('report:export', kind, targetPath),
    workOrder: (taskId: number, targetPath?: string) =>
      ipcRenderer.invoke('report:work-order', taskId, targetPath)
  },
  parts: {
    list: () => ipcRenderer.invoke('parts:list')
  },
  master: {
    save: (entity: string, input: unknown) => ipcRenderer.invoke('master:save', entity, input),
    remove: (entity: string, id: number) => ipcRenderer.invoke('master:remove', entity, id)
  },
  tasks: {
    dashboard: () => ipcRenderer.invoke('tasks:dashboard'),
    list: (filter?: unknown) => ipcRenderer.invoke('tasks:list', filter),
    get: (id: number) => ipcRenderer.invoke('tasks:get', id),
    save: (input: unknown) => ipcRenderer.invoke('tasks:save', input),
    remove: (id: number) => ipcRenderer.invoke('tasks:remove', id),
    machines: () => ipcRenderer.invoke('tasks:machines'),
    technicians: () => ipcRenderer.invoke('tasks:technicians'),
    machineHistory: (machineId: number) => ipcRenderer.invoke('tasks:machine-history', machineId),
    categories: () => ipcRenderer.invoke('tasks:categories'),
    byMachine: () => ipcRenderer.invoke('tasks:by-machine')
  },
  photos: {
    pick: () => ipcRenderer.invoke('photos:pick'),
    open: (path: string) => ipcRenderer.invoke('photos:open', path)
  },
  maintenance: {
    summary: () => ipcRenderer.invoke('maintenance:summary'),
    schedule: () => ipcRenderer.invoke('maintenance:schedule'),
    assets: () => ipcRenderer.invoke('maintenance:assets'),
    history: (limit?: number) => ipcRenderer.invoke('maintenance:history', limit ?? 40),
    complete: (planId: number, extras?: unknown) => ipcRenderer.invoke('maintenance:complete', planId, extras),
    planParts: (planId: number) => ipcRenderer.invoke('maintenance:plan-parts', planId),
    annotate: (historyId: number, detail: unknown) =>
      ipcRenderer.invoke('maintenance:annotate', historyId, detail),
    resetDemo: () => ipcRenderer.invoke('maintenance:reset-demo'),
    today: (horizonDays?: number) => ipcRenderer.invoke('maintenance:today', horizonDays ?? 7),
    defer: (planId: number, days: number, reason: string) =>
      ipcRenderer.invoke('maintenance:defer', planId, days, reason),
    skip: (planId: number, reason: string) => ipcRenderer.invoke('maintenance:skip', planId, reason),
    meter: (assetId: number, hours: number | null, cycles: number | null) =>
      ipcRenderer.invoke('maintenance:meter', assetId, hours, cycles)
  },
  assistant: {
    search: (query: string, assetTag?: string) => ipcRenderer.invoke('assistant:search', query, assetTag),
    ask: (query: string, assetTag?: string) => ipcRenderer.invoke('assistant:ask', query, assetTag),
    lookup: (query: string) => ipcRenderer.invoke('assistant:lookup', query),
    suggestions: () => ipcRenderer.invoke('assistant:suggestions')
  },
  win: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    onStateChange: (cb: (maximized: boolean) => void) => {
      const listener = (_e: unknown, maximized: boolean) => cb(maximized)
      ipcRenderer.on('window:state', listener)
      return () => ipcRenderer.removeListener('window:state', listener)
    }
  },
  platform: process.platform,
}
contextBridge.exposeInMainWorld('factooooo', api)
