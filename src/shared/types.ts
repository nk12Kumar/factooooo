/**
 * Types shared between the Electron main process, the preload bridge and the React renderer.
 * Single source of truth — never duplicate these shapes on either side of the IPC boundary.
 */

export interface SqliteProbe {
  available: boolean
  engine?: string
  version?: string
  testTable?: string
  dbFile?: string
  error?: string
}

export type DriverState = 'active' | 'planned'

export interface DataDriver {
  id: string
  label: string
  state: DriverState
}

export interface SystemInfo {
  app: {
    name: string
    version: string
    stage: string
    isDev: boolean
    bootedAt: string
  }
  runtime: {
    electron: string
    node: string
    chrome: string
    v8: string
    platform: string
    osRelease: string
  }
  storage: {
    dataDir: string
    sqlite: SqliteProbe
  }
  connectivity: {
    drivers: DataDriver[]
  }
}

export interface FactoryOSApi {
  system: {
    info: () => Promise<SystemInfo>
    reprobe: () => Promise<SystemInfo>
  }
  win: {
    minimize: () => Promise<void>
    toggleMaximize: () => Promise<boolean>
    close: () => Promise<void>
    isMaximized: () => Promise<boolean>
    onStateChange: (cb: (maximized: boolean) => void) => () => void
  }
  platform: string
}
