import type { UiPrefs } from '@shared/types'

/**
 * Appearance is applied to <html> as data attributes, and cached in localStorage so the first paint is
 * already the right colour. Reading it from the database alone would mean a white flash on every start
 * for somebody who chose dark, which looks like a fault.
 */

const KEY = 'factooooo.ui'

export const DEFAULT_PREFS: UiPrefs = { theme: 'light', accent: 'teal', density: 'comfortable' }

export function loadCachedPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return DEFAULT_PREFS
    const parsed = JSON.parse(raw) as Partial<UiPrefs>
    return {
      theme: parsed.theme ?? DEFAULT_PREFS.theme,
      accent: parsed.accent ?? DEFAULT_PREFS.accent,
      density: parsed.density ?? DEFAULT_PREFS.density
    }
  } catch {
    return DEFAULT_PREFS
  }
}

export function applyAppearance(prefs: UiPrefs): void {
  const root = document.documentElement
  const resolved =
    prefs.theme === 'system'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : prefs.theme

  root.dataset.theme = resolved
  root.dataset.accent = prefs.accent
  root.dataset.density = prefs.density
  root.dataset.themeChoice = prefs.theme

  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    // A locked-down profile can refuse storage; the app still works, it just starts in the default.
  }
}

/** Keep "follow Windows" honest: when Windows changes, the app changes with it. */
export function watchSystemTheme(prefs: UiPrefs): () => void {
  if (prefs.theme !== 'system') return () => undefined
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => applyAppearance(prefs)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
