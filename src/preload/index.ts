import { contextBridge, ipcRenderer } from 'electron'
import type { FactoooooApi } from '../shared/types'

const api: FactoooooApi = {
  system: {
    info: () => ipcRenderer.invoke('system:info'),
    reprobe: () => ipcRenderer.invoke('system:reprobe'),
    reportError: (message: string) => ipcRenderer.invoke('system:report-error', message)
  },
  maintenance: {
    summary: () => ipcRenderer.invoke('maintenance:summary'),
    schedule: () => ipcRenderer.invoke('maintenance:schedule'),
    assets: () => ipcRenderer.invoke('maintenance:assets'),
    history: (limit?: number) => ipcRenderer.invoke('maintenance:history', limit ?? 40),
    complete: (planId: number) => ipcRenderer.invoke('maintenance:complete', planId),
    resetDemo: () => ipcRenderer.invoke('maintenance:reset-demo')
  },
  assistant: {
    search: (query: string, assetTag?: string) => ipcRenderer.invoke('assistant:search', query, assetTag),
    ask: (query: string, assetTag?: string) => ipcRenderer.invoke('assistant:ask', query, assetTag),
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
