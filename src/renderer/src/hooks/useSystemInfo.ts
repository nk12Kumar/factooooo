import { useEffect, useState } from 'react'
import type { SystemInfo } from '@shared/types'

export function useSystemInfo() {
  const [info, setInfo] = useState<SystemInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const next = await window.factooooo.system.info()
      setInfo(next)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const reprobe = async () => {
    setLoading(true)
    try {
      const next = await window.factooooo.system.reprobe()
      setInfo(next)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  return { info, error, loading, reload: load, reprobe }
}
