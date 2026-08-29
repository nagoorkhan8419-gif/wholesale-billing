/**
 * Per-device preferences.
 *
 * Theme and entry mode belong to the phone, not the shop: the owner may want
 * dark on their handset while the counter tablet stays light, and a fast typist
 * may prefer shorthand while everyone else uses the pad. Org config supplies the
 * default; this overrides it locally.
 *
 * Every read and write is guarded -- localStorage throws outright in some
 * private-browsing and embedded contexts, and a preference is never worth
 * taking the app down for.
 */
import type { Lang } from './i18n'
import type { LineEntryMode, ThemeChoice } from '../data/schema'

const KEY = 'stockbook.prefs.v1'

export interface Prefs {
  theme: ThemeChoice
  /** null means "follow the shop default". */
  lang: Lang | null
  /** null means "follow the org setting". */
  lineEntryMode: LineEntryMode | null
  compactRows: boolean
}

const DEFAULTS: Prefs = { theme: 'auto', lang: null, lineEntryMode: null, compactRows: false }

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS
  } catch {
    return DEFAULTS
  }
}

export function savePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    // A device that cannot store preferences still runs fine on the defaults.
  }
}

/**
 * 'auto' stamps nothing, leaving prefers-color-scheme to decide. An explicit
 * choice stamps data-theme, which wins in both directions.
 */
export function applyTheme(theme: ThemeChoice): void {
  const root = document.documentElement
  if (theme === 'auto') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', theme)
}
