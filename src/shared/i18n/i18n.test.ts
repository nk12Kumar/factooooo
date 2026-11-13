import { describe, expect, it } from 'vitest'
import {
  CATALOGUES,
  DEFAULT_LOCALE,
  LOCALES,
  detectLocale,
  formatIsoDate,
  formatNumber,
  incompleteKeys,
  interpolate,
  isLocaleCode,
  placeholdersOf,
  translate
} from './index'
import type { MessageKey } from './en'

const KEYS = Object.keys(CATALOGUES[DEFAULT_LOCALE]) as MessageKey[]

describe('message catalogues', () => {
  it('has a catalogue for every advertised locale', () => {
    for (const locale of LOCALES) {
      expect(CATALOGUES[locale.code], `missing catalogue for ${locale.code}`).toBeDefined()
    }
  })

  it('leaves no key untranslated in any locale', () => {
    for (const locale of LOCALES) {
      expect(incompleteKeys(locale.code), `${locale.code} is incomplete`).toEqual([])
    }
  })

  it('does not add keys that English does not have', () => {
    for (const locale of LOCALES) {
      const extra = Object.keys(CATALOGUES[locale.code]).filter((k) => !(KEYS as string[]).includes(k))
      expect(extra, `${locale.code} has unknown keys`).toEqual([])
    }
  })

  it('keeps the same placeholders in every translation', () => {
    // A translation that drops {count} would render a sentence with no number in it — the sort of
    // bug that only shows up on a screen nobody tests in that language.
    for (const locale of LOCALES) {
      for (const key of KEYS) {
        const source = placeholdersOf(CATALOGUES[DEFAULT_LOCALE][key])
        if (source.length === 0) continue
        expect(placeholdersOf(CATALOGUES[locale.code][key]), `${locale.code}:${key}`).toEqual(source)
      }
    }
  })

  it('has no empty strings', () => {
    for (const locale of LOCALES) {
      for (const key of KEYS) {
        expect(CATALOGUES[locale.code][key].trim().length, `${locale.code}:${key}`).toBeGreaterThan(0)
      }
    }
  })
})

describe('translate', () => {
  it('interpolates parameters', () => {
    expect(translate('en', 'state.daysLate', { count: 4 })).toBe('4 days late')
    expect(translate('de', 'state.daysLate', { count: 4 })).toBe('4 Tage überfällig')
  })

  it('represents every locale without falling back to the raw key', () => {
    for (const locale of LOCALES) {
      const text = translate(locale.code, 'nav.primary')
      expect(text).not.toContain('nav.primary')
      expect(text.length).toBeGreaterThan(2)
    }
  })

  it('leaves unknown placeholders visible instead of printing undefined', () => {
    expect(interpolate('{a} and {b}', { a: 'x' })).toBe('x and {b}')
  })

  it('survives a locale it does not know', () => {
    // @ts-expect-error deliberately invalid locale, as would arrive from a hand-edited database
    expect(translate('xx', 'nav.primary')).toBe('Planned Maintenance')
  })
})

describe('locale detection and formatting', () => {
  it('maps platform locales onto catalogues', () => {
    expect(detectLocale('de-DE')).toBe('de')
    expect(detectLocale('zh-Hans-CN')).toBe('zh')
    expect(detectLocale('ta_IN')).toBe('ta')
    expect(detectLocale('ja')).toBe('ja')
    expect(detectLocale('pt-BR')).toBe('en')
    expect(detectLocale(undefined)).toBe('en')
  })

  it('validates locale codes', () => {
    expect(isLocaleCode('de')).toBe(true)
    expect(isLocaleCode('klingon')).toBe(false)
    expect(isLocaleCode(undefined)).toBe(false)
  })

  it('formats numbers and dates for the locale', () => {
    expect(formatNumber('de', 15200)).toMatch(/15[.\s]?200/)
    expect(formatNumber('en', 15200)).toContain('15,200')
    expect(formatIsoDate('en', '2026-11-12')).toContain('2026')
    expect(formatIsoDate('ja', '2026-11-12')).toContain('2026')
    expect(formatIsoDate('en', null)).toBe('—')
  })
})
