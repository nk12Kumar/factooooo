import { en, type MessageKey, type Messages } from './en'
import { de } from './de'
import { fr } from './fr'
import { es } from './es'
import { ja } from './ja'
import { zh } from './zh'
import { ta } from './ta'

export type { MessageKey, Messages }

export type LocaleCode = 'en' | 'de' | 'fr' | 'es' | 'ja' | 'zh' | 'ta'

export interface LocaleMeta {
  code: LocaleCode
  /** English name, for anywhere the native name would be unreadable */
  label: string
  /** the name as its own speakers write it */
  native: string
  /** BCP 47 tag for Intl number and date formatting */
  intl: string
}

export const LOCALES: LocaleMeta[] = [
  { code: 'en', label: 'English', native: 'English', intl: 'en-GB' },
  { code: 'de', label: 'German', native: 'Deutsch', intl: 'de-DE' },
  { code: 'fr', label: 'French', native: 'Français', intl: 'fr-FR' },
  { code: 'es', label: 'Spanish', native: 'Español', intl: 'es-ES' },
  { code: 'ja', label: 'Japanese', native: '日本語', intl: 'ja-JP' },
  { code: 'zh', label: 'Chinese', native: '中文', intl: 'zh-CN' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்', intl: 'ta-IN' }
]

export const CATALOGUES: Record<LocaleCode, Messages> = { en, de, fr, es, ja, zh, ta }

export const DEFAULT_LOCALE: LocaleCode = 'en'

export function isLocaleCode(value: unknown): value is LocaleCode {
  return typeof value === 'string' && LOCALES.some((l) => l.code === value)
}

/**
 * Map a platform locale ("de-AT", "zh-Hans-CN") onto a catalogue we actually have.
 * Falls back to English rather than showing a half-empty interface.
 */
export function detectLocale(fromSystem?: string): LocaleCode {
  if (!fromSystem) return DEFAULT_LOCALE
  const base = fromSystem.toLowerCase().split(/[-_]/)[0]
  return isLocaleCode(base) ? base : DEFAULT_LOCALE
}

/** Replace {placeholders}. Unknown parameters are left untouched rather than printing "undefined". */
export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole
  )
}

/** Translate a key. Any missing translation falls back to English, never to the raw key. */
export function translate(
  locale: LocaleCode,
  key: MessageKey,
  params?: Record<string, string | number>
): string {
  const table = CATALOGUES[locale] ?? CATALOGUES[DEFAULT_LOCALE]
  const message = table[key] ?? CATALOGUES[DEFAULT_LOCALE][key]
  return interpolate(message, params)
}

/** Keys a locale is missing or has left empty. Used by the completeness test. */
export function incompleteKeys(locale: LocaleCode): MessageKey[] {
  const table = CATALOGUES[locale]
  return (Object.keys(CATALOGUES[DEFAULT_LOCALE]) as MessageKey[]).filter(
    (key) => !table[key] || table[key].trim().length === 0
  )
}

/** Placeholder names used by a message, e.g. "{count} days late" → ["count"]. */
export function placeholdersOf(message: string): string[] {
  return [...message.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
}

export function localeIntl(locale: LocaleCode): string {
  return LOCALES.find((l) => l.code === locale)?.intl ?? 'en-GB'
}

export function formatNumber(locale: LocaleCode, value: number): string {
  return new Intl.NumberFormat(localeIntl(locale)).format(value)
}

/**
 * Format an ISO calendar date for display. Dates are stored as YYYY-MM-DD and interpreted as UTC
 * calendar days, so they are formatted from the parts rather than through a local-time Date.
 */
export function formatIsoDate(locale: LocaleCode, iso: string | null): string {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return new Intl.DateTimeFormat(localeIntl(locale), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date)
}
