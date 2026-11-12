import type { FactoryOSApi } from '../shared/types'

declare global {
  interface Window {
    factoryos: FactoryOSApi
  }
}

export {}
