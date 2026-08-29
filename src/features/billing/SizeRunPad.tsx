/**
 * Mode C -- the size row lives INSIDE the keypad.
 *
 * Two things make a real wholesale line fast:
 *
 *  1. "Same for all sizes" at the top. Most runs are one quantity across the
 *     whole size list, so one number fills them all; anything unusual is then
 *     corrected in the cell below.
 *  2. Digits accumulate on the ACTIVE size. Focus only moves when you tap the
 *     next size or the arrow key -- so 10, 24 and 100 are all typable. Jumping
 *     after a single digit is available in Settings for anyone who prefers it,
 *     but it cannot type a two-digit quantity, which is why it is not default.
 */
import { useState } from 'react'
import type { UseLineDraft } from './useLineDraft'

export default function SizeRunPad({
  draft,
  onAdd,
  addLabel,
  fillAllLabel = 'Same for all sizes',
}: {
  draft: UseLineDraft
  onAdd: () => void
  addLabel: string
  fillAllLabel?: string
}) {
  const { cells, canAdd } = draft
  const [allValue, setAllValue] = useState('')

  return (
    <div
      className="no-print border-t border-hairline bg-app pt-2 pb-3"
      style={{ boxShadow: 'var(--shadow-pad)' }}
    >
      {cells.length > 0 && (
        <div className="mb-2 flex items-center gap-2 px-2">
          <label className="flex-1 text-[13px] text-ink-2">{fillAllLabel}</label>
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            value={allValue}
            placeholder="—"
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '')
              setAllValue(digits)
              draft.fillAll(digits ? Number(digits) : undefined)
            }}
            className="tabular w-20 rounded-lg border px-2 py-2 text-center text-[17px] font-bold outline-none focus:border-accent"
            style={{
              background: 'var(--bg-key)',
              borderColor: allValue ? 'var(--accent)' : 'var(--border)',
              color: 'var(--text-1)',
            }}
          />
        </div>
      )}

      {/* The size strip is part of the pad, where the thumb already is. */}
      <div className="mb-2 flex gap-1 overflow-x-auto px-2">
        {cells.length === 0 ? (
          <div className="w-full py-3 text-center text-[13px] text-ink-3">
            Sizes appear here once a colour is picked
          </div>
        ) : (
          cells.map((c) => (
            <button
              key={c.slug}
              disabled={c.isOut}
              onClick={() => draft.setActiveSize(c.slug)}
              className="min-w-[52px] flex-1 rounded-md px-1 py-2 text-center transition"
              style={{
                background: c.isOver
                  ? 'var(--bad)'
                  : c.isActive
                    ? 'var(--accent)'
                    : c.isOut
                      ? 'var(--bg-key-alt)'
                      : 'var(--bg-key)',
                color:
                  c.isOver || c.isActive
                    ? 'var(--accent-ink)'
                    : c.isOut
                      ? 'var(--text-3)'
                      : 'var(--text-1)',
                border: '1px solid var(--border)',
              }}
            >
              <div className="text-[11px] opacity-80">{c.label}</div>
              <div className="tabular text-[17px] font-bold">
                {c.isOut ? 'out' : c.qty === undefined ? '–' : c.qty}
              </div>
            </button>
          ))
        )}
      </div>

      <div className="grid grid-cols-3 gap-1.5 px-2">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
          <PadKey key={d} onClick={() => draft.pressDigit(d)}>
            {d}
          </PadKey>
        ))}
        <PadKey
          onClick={draft.nextSize}
          style={{ background: 'var(--bg-key-alt)', color: 'var(--text-2)' }}
          title="Move to the next size"
        >
          <span className="text-[18px]">→</span>
        </PadKey>
        <PadKey onClick={() => draft.pressDigit(0)}>0</PadKey>
        <PadKey onClick={draft.backspace}>⌫</PadKey>
      </div>

      <div className="px-2 pt-2">
        <button
          onClick={() => {
            onAdd()
            setAllValue('')
          }}
          disabled={!canAdd}
          className="w-full rounded-lg py-3.5 text-[15px] font-medium transition active:scale-[0.99]"
          style={{
            background: canAdd ? 'var(--accent)' : 'var(--bg-key)',
            color: canAdd ? 'var(--accent-ink)' : 'var(--text-3)',
          }}
        >
          {addLabel}
        </button>
      </div>
    </div>
  )
}

function PadKey({
  children,
  onClick,
  style,
  title,
}: {
  children: React.ReactNode
  onClick: () => void
  style?: React.CSSProperties
  title?: string
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="rounded-lg py-3.5 text-[22px] font-medium transition active:scale-95"
      style={{
        background: 'var(--bg-key)',
        color: 'var(--text-1)',
        border: '1px solid var(--border)',
        ...style,
      }}
    >
      {children}
    </button>
  )
}
