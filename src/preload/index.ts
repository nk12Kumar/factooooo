import { contextBridge, ipcRenderer } from 'electron'
import type { FactoooooApi } from '../shared/types'

const api: FactoooooApi = {
  system: {
    info: () => ipcRenderer.invoke('system:info'),
    reprobe: () => ipcRenderer.invoke('system:reprobe')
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
