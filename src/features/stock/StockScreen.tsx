/**
 * The colour x size matrix, on a four-step heat: out, low, ok, deep.
 *
 * Numbers stay legible on every step -- a heatmap you cannot read the numbers
 * on is decoration. Filtering is in memory over the whole catalog, so it works
 * offline and returns as fast as you can type.
 */
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Empty, Input, Segmented } from '../../components/ui'
import { formatMoney } from '../../lib/money'
import { slugSegment } from '../../lib/variants'
import { stockValue } from '../../data/items'
import { can } from '../../data/users'
import { useApp, useCostOf, useT } from '../../store'
import type { Item } from '../../data/schema'

type Filter = 'all' | 'low' | 'out'

export default function StockScreen() {
  const navigate = useNavigate()
  const t = useT()
  const org = useApp((s) => s.org)
  const items = useApp((s) => s.items)
  const profile = useApp((s) => s.profile)
  const costOf = useCostOf()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [openId, setOpenId] = useState<string | null>(null)

  const showValue = can.viewOrgTotals(profile)
  const totalPcs = items.reduce((s, i) => s + (i.stockOnHand ?? 0), 0)
  const value = useMemo(() => stockValue(items, costOf), [items, costOf])

  const { lowCount, outCount } = useMemo(() => {
    let low = 0
    let out = 0
    for (const item of items) {
      for (const qty of Object.values(item.stock ?? {})) {
        if (qty <= 0) out++
        else if (item.reorderLevel > 0 && qty <= item.reorderLevel) low++
      }
    }
    return { lowCount: low, outCount: out }
  }, [items])

  const filtered = items.filter((item) => {
    const needle = q.trim().toLowerCase()
    const matches =
      !needle ||
      item.name.toLowerCase().includes(needle) ||
      item.sku.toLowerCase().includes(needle) ||
      item.colors.some((c) => c.toLowerCase().includes(needle))
    if (!matches) return false
    if (filter === 'all') return true
    const values = Object.values(item.stock ?? {})
    if (filter === 'out') return values.some((v) => v <= 0)
    return values.some((v) => v > 0 && item.reorderLevel > 0 && v <= item.reorderLevel)
  })

  return (
    <div>
      {/*
        * Both of these are shop-wide figures, so neither is a manager's to see.
        * They still get every per-product and per-combination count, which is
        * what they actually need to sell from.
        */}
      {showValue ? (
        <div className="bg-surface px-4 py-3">
          <div className="cond tabular text-[26px] font-bold text-ink">
            {totalPcs.toLocaleString('en-IN')} {t('stock.pcs')}
          </div>
          <div className="text-[13px] text-ink-2">
            {t('stock.value')} {formatMoney(value, org.currencySymbol)} · {t('stock.atCost')}
          </div>
        </div>
      ) : (
        <div className="bg-surface px-4 py-3">
          <div className="cond text-[17px] font-bold text-ink">
            {items.length} {items.length === 1 ? 'product' : 'products'}
          </div>
          <div className="text-[13px] text-ink-2">
            Counts are per colour and size. Shop totals sit with the owner.
          </div>
        </div>
      )}

      <div className="space-y-2 px-4 py-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('stock.searchPlaceholder')} />
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('stock.all') },
            { value: 'low', label: `${t('stock.low')} ${lowCount}` },
            { value: 'out', label: `${t('stock.out')} ${outCount}` },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="p-4">
          <Empty
            title={items.length === 0 ? 'No products yet' : 'Nothing matches'}
            hint={
              items.length === 0
                ? 'Add a product, or import your existing stock sheet.'
                : undefined
            }
            action={
              items.length === 0 ? (
                <div className="flex gap-2">
                  <Button onClick={() => navigate('/stock/new')}>Add product</Button>
                  <Button variant="ghost" onClick={() => navigate('/import')}>
                    Import sheet
                  </Button>
                </div>
              ) : undefined
            }
          />
        </div>
      ) : (
        filtered.map((item) => (
          <ItemMatrix
            key={item.id}
            item={item}
            open={openId === item.id}
            onToggle={() => setOpenId(openId === item.id ? null : item.id)}
            onEdit={() => navigate(`/stock/${item.id}`)}
          />
        ))
      )}

      <div className="px-4 py-4">
        <Button className="w-full" variant="ghost" onClick={() => navigate('/stock/new')}>
          {t('stock.addProduct')}
        </Button>
      </div>
    </div>
  )
}

/** Four steps, chosen so the number stays readable on every one. */
function heatFor(qty: number, reorder: number): { bg: string; ink: string } {
  if (qty <= 0) return { bg: 'var(--heat-0)', ink: 'var(--heat-0-ink)' }
  if (reorder > 0 && qty <= reorder) return { bg: 'var(--heat-1)', ink: 'var(--heat-1-ink)' }
  if (qty < 10) return { bg: 'var(--heat-2)', ink: 'var(--heat-2-ink)' }
  return { bg: 'var(--heat-3)', ink: 'var(--heat-3-ink)' }
}

function ItemMatrix({
  item,
  open,
  onToggle,
  onEdit,
}: {
  item: Item
  open: boolean
  onToggle: () => void
  onEdit: () => void
}) {
  const outCount = Object.values(item.stock ?? {}).filter((v) => v <= 0).length

  return (
    <div className="border-b border-hairline bg-surface">
      <div className="flex cursor-pointer items-center justify-between px-4 py-3" onClick={onToggle}>
        <div className="min-w-0">
          <div className="truncate text-[15px] font-medium text-ink">{item.name}</div>
          <div className="text-[13px] text-ink-2">
            {item.colors.length} colours × {item.sizes.length} sizes
            {item.hsnSac ? ` · HSN ${item.hsnSac}` : ''}
            {outCount > 0 && <span style={{ color: 'var(--bad)' }}> · {outCount} out</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="cond tabular text-[19px] font-bold text-ink">
            {item.stockOnHand ?? 0}
          </span>
          <span className="text-[13px] text-ink-3">{open ? '▴' : '▾'}</span>
        </div>
      </div>

      {open && (
        <div className="overflow-x-auto px-4 pb-3">
          <table className="w-full border-separate" style={{ borderSpacing: '2px' }}>
            <thead>
              <tr>
                <th className="w-20" />
                {item.sizes.map((size) => (
                  <th key={size} className="pb-1 text-[11px] font-medium text-ink-2">
                    {size}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {item.colors.map((color) => (
                <tr key={color}>
                  <td className="pr-2 text-right text-[12px] text-ink-2">{color}</td>
                  {item.sizes.map((size) => {
                    const qty =
                      item.stock?.[`${slugSegment(color)}__${slugSegment(size)}`] ?? 0
                    const heat = heatFor(qty, item.reorderLevel)
                    return (
                      <td
                        key={size}
                        className="tabular rounded py-1.5 text-center text-[13px] font-medium"
                        style={{ background: heat.bg, color: heat.ink }}
                      >
                        {qty}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <button onClick={onEdit} className="mt-2 text-[13px] text-accent">
            Edit product
          </button>
        </div>
      )}
    </div>
  )
}
