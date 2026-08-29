import { useMemo, useState } from 'react'
import { formatMoney } from '../../lib/money'
import { slugSegment } from '../../lib/variants'
import { Empty, Input, Sheet } from '../../components/ui'
import type { Item, Party, PartyType } from '../../data/schema'
import { useT } from '../../store'

/** Substring match over the in-memory catalog -- no query, so it works offline. */
export function ProductPicker({
  items,
  recentIds,
  currencySymbol,
  onPick,
}: {
  items: Item[]
  recentIds: string[]
  currencySymbol: string
  onPick: (item: Item) => void
}) {
  const [q, setQ] = useState('')
  const t = useT()

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) {
      // Recently billed first: the same twenty products carry most of the day.
      const recent = recentIds
        .map((id) => items.find((i) => i.id === id))
        .filter(Boolean) as Item[]
      return [...recent, ...items.filter((i) => !recentIds.includes(i.id))].slice(0, 12)
    }
    return items
      .filter(
        (i) =>
          i.name.toLowerCase().includes(needle) ||
          i.sku.toLowerCase().includes(needle) ||
          i.colors.some((c) => c.toLowerCase().includes(needle)),
      )
      .slice(0, 24)
  }, [q, items, recentIds])

  return (
    <div className="p-4">
      <Input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('bill.searchProduct')}
      />
      {!q && (
        <div className="mt-3 mb-1 text-[12px] tracking-wide text-ink-3 uppercase">
          {t('bill.recent')}
        </div>
      )}
      <div className="mt-2 space-y-1.5">
        {results.length === 0 ? (
          <Empty title={t('prod.nothingMatches')} hint={t('stock.searchPlaceholder')} />
        ) : (
          results.map((item) => (
            <button
              key={item.id}
              onClick={() => onPick(item)}
              className="card flex w-full items-center justify-between px-3.5 py-3 text-left"
            >
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-medium text-ink">
                  {item.name}
                </span>
                <span className="block text-[13px] text-ink-2">
                  {item.colors.length} colours × {item.sizes.length} sizes · {item.stockOnHand} pcs
                </span>
              </span>
              <span className="tabular shrink-0 text-[15px] text-ink-2">
                {formatMoney(item.salePrice, currencySymbol)}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  )
}

/** Colour chips, each showing what is left in that colour. */
export function ColorChips({
  item,
  selected,
  onPick,
}: {
  item: Item
  selected: string
  onPick: (color: string) => void
}) {
  return (
    <div className="flex gap-1.5 overflow-x-auto px-4 py-2">
      {item.colors.map((color) => {
        const slug = slugSegment(color)
        const left = item.sizes.reduce(
          (sum, size) => sum + (item.stock?.[`${slug}__${slugSegment(size)}`] ?? 0),
          0,
        )
        const active = slug === selected
        return (
          <button
            key={color}
            onClick={() => onPick(color)}
            className="shrink-0 rounded-lg border px-3 py-2 text-left transition"
            style={{
              background: active ? 'var(--accent-wash)' : 'var(--bg-surface)',
              borderColor: active ? 'var(--accent)' : 'var(--border)',
            }}
          >
            <div className="text-[14px] font-medium text-ink">{color}</div>
            <div className="tabular text-[12px] text-ink-3">{left} pcs</div>
          </button>
        )
      })}
    </div>
  )
}

export function PartyPicker({
  open,
  onClose,
  parties,
  type,
  balanceOf,
  currencySymbol,
  onPick,
}: {
  open: boolean
  onClose: () => void
  parties: Party[]
  type: PartyType
  balanceOf: (id: string) => number
  currencySymbol: string
  onPick: (party: Party) => void
}) {
  const [q, setQ] = useState('')
  const t = useT()
  const list = parties
    .filter((p) => p.type === type || p.type === 'both')
    .filter((p) => {
      const needle = q.trim().toLowerCase()
      return (
        !needle ||
        p.name.toLowerCase().includes(needle) ||
        p.phone.replace(/\D/g, '').includes(needle.replace(/\D/g, ''))
      )
    })

  return (
    <Sheet open={open} onClose={onClose} title={type === 'customer' ? t('party.customer') : t('party.supplier')}>
      <div className="p-4">
        <Input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('party.searchPlaceholder')}
        />
      </div>
      <div className="border-t border-hairline">
        {list.length === 0 ? (
          <div className="p-4">
            <Empty title={t('party.noneYet')} />
          </div>
        ) : (
          list.map((p) => {
            const bal = balanceOf(p.id)
            return (
              <button
                key={p.id}
                onClick={() => {
                  onPick(p)
                  onClose()
                }}
                className="flex w-full items-center justify-between border-b border-hairline bg-surface px-4 py-3.5 text-left active:bg-sunken"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium text-ink">{p.name}</span>
                  <span className="block truncate text-[13px] text-ink-2">
                    {p.phone} {p.billingAddress ? `· ${p.billingAddress}` : ''}
                  </span>
                </span>
                {bal !== 0 && (
                  <span className="tabular shrink-0 text-[14px] text-ink-2">
                    {formatMoney(Math.abs(bal), currencySymbol)}
                  </span>
                )}
              </button>
            )
          })
        )}
      </div>
    </Sheet>
  )
}
