import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { SettingsSnapshot, SettingsUpdate } from '../../../shared/api'

interface SettingsContextValue {
  snapshot: SettingsSnapshot | null
  loading: boolean
  error: string | null
  update: (update: SettingsUpdate) => Promise<void>
  setApiKey: (provider: string, key: string) => Promise<void>
  clearApiKey: (provider: string) => Promise<void>
  refresh: () => Promise<void>
}

const SettingsContext = createContext<SettingsContextValue | null>(null)

function applyTheme(theme: 'dark' | 'light' | 'system'): void {
  const dark =
    theme === 'dark' ||
    (theme === 'system' && !window.matchMedia('(prefers-color-scheme: light)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  window.api.window.setOverlayTheme(dark ? 'dark' : 'light')
}

export function useSettingsState(): SettingsContextValue {
  const [snapshot, setSnapshot] = useState<SettingsSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = async (): Promise<void> => {
    try {
      const result = await window.api.settings.get()
      setSnapshot(result)
      applyTheme(result.settings.theme)
      setError(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Falha ao ler as preferências.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    window.api.settings
      .get()
      .then((result) => {
        if (cancelled) return
        setSnapshot(result)
        applyTheme(result.settings.theme)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        setError(reason instanceof Error ? reason.message : 'Falha ao ler as preferências.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const theme = snapshot?.settings.theme

  useEffect(() => {
    if (!theme) return
    applyTheme(theme)
    const media = window.matchMedia('(prefers-color-scheme: light)')
    const listener = (): void => {
      if (theme === 'system') applyTheme('system')
    }
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [theme])

  const update = async (updatePayload: SettingsUpdate): Promise<void> => {
    const result = await window.api.settings.update(updatePayload)
    setSnapshot(result)
  }

  const setApiKey = async (provider: string, key: string): Promise<void> => {
    const result = await window.api.settings.setKey(provider, key)
    setSnapshot(result)
  }

  const clearApiKey = async (provider: string): Promise<void> => {
    const result = await window.api.settings.clearKey(provider)
    setSnapshot(result)
  }

  return useMemo(
    () => ({
      snapshot,
      loading,
      error,
      update,
      setApiKey,
      clearApiKey,
      refresh: load
    }),
    [snapshot, loading, error]
  )
}

export function SettingsProvider({
  value,
  children
}: {
  value: SettingsContextValue
  children: ReactNode
}): React.JSX.Element {
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext)
  if (!context) throw new Error('useSettings usado fora do SettingsProvider.')
  return context
}
