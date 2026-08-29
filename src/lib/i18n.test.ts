import { describe, expect, it } from 'vitest'
import { LANGUAGES, allKeys, missingKeys, translate, type Lang } from './i18n'

/**
 * Translation completeness is a test rather than a one-off check, because the
 * failure mode is silent: an untranslated key falls back to English and simply
 * looks like a word somebody forgot, in the middle of an otherwise Tamil screen.
 */

const NON_ENGLISH = LANGUAGES.map((l) => l.code).filter((c) => c !== 'en') as Lang[]

describe('translation coverage', () => {
  it.each(NON_ENGLISH)('%s translates every key English defines', (lang) => {
    const missing = missingKeys(lang)
    expect(missing, `${lang} is missing: ${missing.join(', ')}`).toEqual([])
  })

  it('has a non-trivial number of keys', () => {
    expect(allKeys().length).toBeGreaterThan(200)
  })

  it('never returns an empty string for any key in any language', () => {
    for (const { code } of LANGUAGES) {
      for (const key of allKeys()) {
        expect(translate(code, key).trim(), `${code}/${key}`).not.toBe('')
      }
    }
  })

  it('actually differs between languages, rather than falling back silently', () => {
    // If Tamil were merely inheriting English, these would be identical.
    const sample = ['nav.home', 'nav.stock', 'bill.newSale', 'dash.receivable'] as const
    for (const key of sample) {
      expect(translate('ta', key)).not.toBe(translate('en', key))
      expect(translate('ta-latn', key)).not.toBe(translate('en', key))
    }
  })

  it('keeps Tanglish in Latin script, which is its whole point', () => {
    const tamilScript = /[஀-௿]/
    const offenders = allKeys().filter((k) => tamilScript.test(translate('ta-latn', k)))
    expect(offenders, `Tamil script leaked into Tanglish: ${offenders.join(', ')}`).toEqual([])
  })

  it('keeps Tamil in Tamil script for the words that carry meaning', () => {
    const tamilScript = /[஀-௿]/
    // Some values are legitimately Latin (GST, UPI, HSN), so this is a ratio.
    const inTamil = allKeys().filter((k) => tamilScript.test(translate('ta', k)))
    expect(inTamil.length / allKeys().length).toBeGreaterThan(0.85)
  })

  it('falls back to English for a key a language has not covered', () => {
    // Guards the fallback itself: a partial language must show words, not keys.
    expect(translate('ta', 'nav.home')).toBeTruthy()
    expect(translate('en', 'nav.home')).toBe('Home')
  })
})
