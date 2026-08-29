/**
 * Paid / part / unpaid is carried by a left edge bar, not a badge you have to
 * read. The eye sorts colour faster than text.
 */
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Empty, Segmented } from '../../components/ui'
import { formatMoney } from '../../lib/money'
import { monthKeyOf } from '../../data/base'
import { useApp } from '../../store'
import { can } from '../../data/users'
import type { SaleInvoice } from '../../data/schema'

type Filter = 'all' | 'unpaid' | 'part'

export default function SalesListScreen() {
  const navigate = useNavigate()
  const org = useApp((s) => s.org)
  const invoices = useApp((s) => s.invoices)
  const profile = useApp((s) => s.profile)
  const showTotals = can.viewOrgTotals(profile)
  const [filter, setFilter] = useState<Filter>('all')

  const money = (p: number) => formatMoney(p, org.currencySymbol)
  const thisMonth = monthKeyOf()

  const filtered = useMemo(() => {
    return invoices.filter((inv) => {
      const due = inv.grandTotal - inv.amountPaid
      if (filter === 'unpaid') return due >= inv.grandTotal && due > 0
      if (filter === 'part') return due > 0 && due < inv.grandTotal
      return true
    })
  }, [invoices, filter])

  const monthTotal = invoices
    .filter((i) => i.monthKey === thisMonth)
    .reduce((sum, i) => sum + i.grandTotal, 0)
  const monthCount = invoices.filter((i) => i.monthKey === thisMonth).length

  const unpaidCount = invoices.filter((i) => i.grandTotal - i.amountPaid >= i.grandTotal).length
  const partCount = invoices.filter((i) => {
    const due = i.grandTotal - i.amountPaid
    return due > 0 && due < i.grandTotal
  }).length

  const groups = useMemo(() => groupByDay(filtered), [filtered])

  return (
    <div>
      <div className="sticky top-0 z-10 bg-app px-4 pt-3 pb-2">
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All ${invoices.length}` },
            { value: 'unpaid', label: `Unpaid ${unpaidCount}` },
            { value: 'part', label: `Part ${partCount}` },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="p-4">
          <Empty
            title="No bills yet"
            hint="Your first sale bill takes about twenty seconds. Pick a customer, type the size run, save."
            action={<Button onClick={() => navigate('/bill')}>Make the first bill</Button>}
          />
        </div>
      ) : (
        groups.map(([label, rows]) => (
          <div key={label}>
            <div className="px-4 pt-4 pb-1.5 text-[12px] tracking-wide text-ink-3 lowercase">
              {label}
            </div>
            {rows.map((inv) => {
              const due = inv.grandTotal - inv.amountPaid
              const edge =
                due <= 0
                  ? 'var(--ok)'
                  : due >= inv.grandTotal
                    ? 'var(--bad)'
                    : 'var(--warn)'
              const pcs = inv.lines.reduce((s, l) => s + l.totalQty, 0)
              return (
                <div
                  key={inv.id}
                  onClick={() => navigate(`/invoices/${inv.id}`)}
                  className="relative flex cursor-pointer items-start justify-between gap-3 border-b border-hairline bg-surface px-4 py-3.5 active:bg-sunken"
                >
                  <span
                    className="absolute top-0 bottom-0 left-0 w-1"
                    style={{ background: edge }}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-medium text-ink">
                      {inv.partyName}
                    </div>
                    <div className="text-[13px] text-ink-2">
                      #{inv.invoiceNo} · {inv.lines.length} lines · {pcs} pcs
                    </div>
                    {inv.serverAt === null && (
                      <div className="text-[12px]" style={{ color: 'var(--offline)' }}>
                        saved offline, will sync
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="tabular text-[15px] font-medium text-ink">
                      {money(inv.grandTotal)}
                    </div>
                    <div className="tabular text-[13px]" style={{ color: edge }}>
                      {due <= 0 ? 'paid' : due >= inv.grandTotal ? 'unpaid' : `${money(due)} due`}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ))
      )}

      {/* Revenue for the month is the owner's number, not the counter's. */}
      {showTotals && (
        <div className="flex items-center justify-between px-4 py-4 text-[13px] text-ink-2">
          <span>
            This month, {monthCount} bill{monthCount === 1 ? '' : 's'}
          </span>
          <span className="cond tabular text-[17px] font-bold text-ink">{money(monthTotal)}</span>
        </div>
      )}

      <div className="px-4 pb-4">
        <Button className="w-full" onClick={() => navigate('/bill')}>
          + New sale bill
        </Button>
      </div>
    </div>
  )
}

function groupByDay(invoices: SaleInvoice[]): [string, SaleInvoice[]][] {
  const today = new Date().toDateString()
  const map = new Map<string, SaleInvoice[]>()
  for (const inv of invoices) {
    const d = new Date(inv.date)
    const label =
      d.toDateString() === today
        ? 'today'
        : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    map.set(label, [...(map.get(label) ?? []), inv])
  }
  return [...map.entries()]
}
