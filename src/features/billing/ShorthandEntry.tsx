/**
 * Mode B -- type the whole run as one string: "s2 m2 l2 xl2".
 *
 * Fastest in raw taps for a fluent user, and the only mode where the line is a
 * single editable string. It parses INTO the same draft the other modes fill,
 * so what will be added is visible before it is committed -- it is a faster way
 * to fill the grid, not a second code path.
 */
import { useEffect, useState } from 'react'
import { parseSizeShorthand } from '../../lib/variants'
import { formatMoney, toPaise } from '../../lib/money'
import type { UseLineDraft } from './useLineDraft'

export default function ShorthandEntry({
  draft,
  onAdd,
  addLabel,
  currencySymbol,
}: {
  draft: UseLineDraft
  onAdd: () => void
  addLabel: string
  currencySymbol: string
}) {
  const [text, setText] = useState('')
  const [unknown, setUnknown] = useState<string[]>([])

  // Re-parse on every keystroke so the preview below is always what will land.
  useEffect(() => {
    if (!draft.item) return
    const [runPart, ratePart] = text.split('@')
    const parsed = parseSizeShorthand(runPart, draft.item.sizes)
    draft.replaceQty(parsed.quantities)
    setUnknown(parsed.unknown)
    if (ratePart !== undefined) {
      const rate = toPaise(ratePart)
      if (rate > 0) draft.setRate(rate)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, draft.item?.id, draft.colorSlug])

  const filled = draft.cells.filter((c) => (c.qty ?? 0) > 0)

  return (
    <div className="no-print border-t border-hairline bg-app p-3">
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="s2 m2 l2 xl2 @450"
        className="w-full rounded-lg border border-hairline bg-surface px-3.5 py-3 font-mono text-[15px] text-ink outline-none focus:border-accent"
      />

      <div className="mt-2 min-h-[42px]">
        {filled.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {filled.map((c) => (
              <span
                key={c.slug}
                className="tabular rounded-md px-2 py-1 text-[13px]"
                style={{
                  background: c.isOver ? 'var(--bad-wash)' : 'var(--bg-sunken)',
                  color: c.isOver ? 'var(--bad)' : 'var(--text-1)',
                }}
              >
                {c.label} {c.qty}
              </span>
            ))}
            <span className="tabular ml-auto text-[13px] text-ink-2">
              {draft.totalQty} pcs × {formatMoney(draft.rate, currencySymbol)} ={' '}
              <strong className="text-ink">
                {formatMoney(draft.amount, currencySymbol)}
              </strong>
            </span>
          </div>
        ) : (
          <p className="text-[13px] text-ink-3">
            <code className="font-mono">s2 m2</code> — size and quantity ·{' '}
            <code className="font-mono">@450</code> — rate, optional
          </p>
        )}
        {unknown.length > 0 && (
          <p className="mt-1 text-[13px] text-bad">
            Not a size on this product: {unknown.join(', ')}
          </p>
        )}
      </div>

      <button
        onClick={() => {
          onAdd()
          setText('')
        }}
        disabled={!draft.canAdd}
        className="mt-2 w-full rounded-lg py-3.5 text-[15px] font-medium transition active:scale-[0.99]"
        style={{
          background: draft.canAdd ? 'var(--accent)' : 'var(--bg-key)',
          color: draft.canAdd ? 'var(--accent-ink)' : 'var(--text-3)',
        }}
      >
        {addLabel}
      </button>
    </div>
  )
}
