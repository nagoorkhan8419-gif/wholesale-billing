/**
 * Mode A -- tap a size cell, then type the quantity.
 *
 * The clearest read of the three and the easiest to correct, at the cost of two
 * taps per size. Uses the device keyboard rather than a custom pad, so it also
 * suits anyone on a physical keyboard or a tablet.
 */
import { useState } from 'react'
import type { UseLineDraft } from './useLineDraft'

export default function SizeGrid({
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
    <div className="no-print border-t border-hairline bg-app p-3">
      {cells.length > 0 && (
        <div className="mb-3 flex items-center gap-2">
          <label className="flex-1 text-[13px] text-ink-2">{fillAllLabel}</label>
          <input
            inputMode="numeric"
            value={allValue}
            placeholder="—"
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '')
              setAllValue(digits)
              draft.fillAll(digits ? Number(digits) : undefined)
            }}
            className="tabular w-20 rounded-lg border border-hairline bg-surface px-2 py-2 text-center text-[17px] font-bold text-ink outline-none focus:border-accent"
          />
        </div>
      )}
      {cells.length === 0 ? (
        <div className="py-4 text-center text-[13px] text-ink-3">
          Pick a product and colour to enter quantities
        </div>
      ) : (
        <div className="mb-3 grid grid-cols-6 gap-1.5">
          {cells.map((c) => (
            <div key={c.slug} className="text-center">
              <div className="mb-1 text-[11px] text-ink-2">{c.label}</div>
              <input
                inputMode="numeric"
                pattern="[0-9]*"
                disabled={c.isOut}
                value={c.qty ?? ''}
                placeholder={c.isOut ? 'out' : '–'}
                onFocus={() => draft.setActiveSize(c.slug)}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '')
                  draft.setQtyFor(c.slug, v ? Number(v) : undefined)
                }}
                className="tabular w-full rounded-md border px-1 py-2.5 text-center text-[17px] font-bold outline-none"
                style={{
                  background: c.isOut ? 'var(--bg-key-alt)' : 'var(--bg-key)',
                  borderColor: c.isOver ? 'var(--bad)' : 'var(--border)',
                  color: c.isOver ? 'var(--bad)' : 'var(--text-1)',
                }}
              />
              {/* Stock under each size, so the limit is visible before it is hit. */}
              <div className="mt-0.5 text-[11px] text-ink-3">{c.stock}</div>
            </div>
          ))}
        </div>
      )}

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
  )
}
