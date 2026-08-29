/**
 * Language lives in the header, not in Settings.
 *
 * A manager who cannot read the app cannot navigate to the screen that fixes
 * it -- burying the switch in Settings makes it unreachable for exactly the
 * person who needs it. The current language is always on screen, one tap away
 * from changing, and the choice is per-device.
 */
import { useState } from 'react'
import { LANGUAGES, type Lang } from '../lib/i18n'
import { setPrefs, useApp, useLang } from '../store'
import { Sheet } from './ui'

/** Short badge for the header: EN · த · TA */
const BADGE: Record<Lang, string> = {
  en: 'EN',
  ta: 'த',
  'ta-latn': 'TA',
}

export default function LanguageSwitch() {
  const lang = useLang()
  const following = useApp((s) => s.prefs.lang) === null
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Change language"
        className="rounded-md border border-hairline px-2 py-1 text-[12px] font-medium text-ink-2"
      >
        {BADGE[lang]}
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title="Language · மொழி">
        <div className="p-4">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              onClick={() => {
                setPrefs({ lang: l.code })
                setOpen(false)
              }}
              className="flex w-full items-center justify-between border-b border-hairline py-3.5 text-left"
            >
              <span>
                <span className="block text-[16px] text-ink">{l.native}</span>
                <span className="block text-[13px] text-ink-2">
                  {l.code === 'ta-latn' ? 'Tamil in English letters' : l.label}
                </span>
              </span>
              {lang === l.code && !following && (
                <span className="text-[16px] text-accent">✓</span>
              )}
            </button>
          ))}

          <button
            onClick={() => {
              setPrefs({ lang: null })
              setOpen(false)
            }}
            className="flex w-full items-center justify-between py-3.5 text-left"
          >
            <span>
              <span className="block text-[16px] text-ink">Same as shop</span>
              <span className="block text-[13px] text-ink-2">
                Follow whatever the owner has set
              </span>
            </span>
            {following && <span className="text-[16px] text-accent">✓</span>}
          </button>

          <p className="pt-2 text-[12px] text-ink-3">
            This choice is for this phone only. Money and quantities stay in digits in
            every language, and printed bills stay in English.
          </p>
        </div>
      </Sheet>
    </>
  )
}
