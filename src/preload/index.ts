import { contextBridge, ipcRenderer } from 'electron'
import type { FactoooooApi, UiPrefs } from '../shared/types'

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
    setUser: (id: number) => ipcRenderer.invoke('settings:set-user', id),
    setUi: (prefs: UiPrefs) => ipcRenderer.invoke('settings:set-ui', prefs)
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
    demoCount: () => ipcRenderer.invoke('tasks:demo-count'),
    clearDemo: () => ipcRenderer.invoke('tasks:clear-demo'),
    categories: () => ipcRenderer.invoke('tasks:categories'),
    byMachine: () => ipcRenderer.invoke('tasks:by-machine')
  },
  photos: {
    pick: () => ipcRenderer.invoke('photos:pick'),
    open: (path: string) => ipcRenderer.invoke('photos:open', path)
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
// Which platform the window is on. The title bar needs it: macOS supplies its own window buttons.
contextBridge.exposeInMainWorld('factoooooPlatform', process.platform)
