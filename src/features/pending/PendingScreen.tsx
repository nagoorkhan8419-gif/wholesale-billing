/**
 * One number, one bar, oldest first — readable in three seconds.
 *
 * The owner's real question is "who is late", so age drives the sort and the
 * colour. The amount is never the reason a row is at the top.
 *
 * A manager sees this screen for customers only, and without the shop-wide
 * total: per-customer pending is theirs to collect, the aggregate is not.
 */
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Empty, Segmented } from '../../components/ui'
import { formatMoney } from '../../lib/money'
import { AGING_BUCKETS, bucketFor, emptyAging, type Aging } from '../../data/parties'
import { can } from '../../data/users'
import { useApp, useBalanceOf, useT } from '../../store'
import type { Paise, PartyType } from '../../data/schema'

const BUCKET_COLOR: Record<string, string> = {
  '0-30': 'var(--ok)',
  '31-60': 'var(--warn)',
  '61-90': 'var(--flow-out)',
  '90+': 'var(--bad)',
}

export default function PendingScreen() {
  const navigate = useNavigate()
  const t = useT()
  const org = useApp((s) => s.org)
  const parties = useApp((s) => s.parties)
  const invoices = useApp((s) => s.invoices)
  const purchases = useApp((s) => s.purchases)
  const profile = useApp((s) => s.profile)
  const balanceOf = useBalanceOf()

  const isAdmin = can.viewSupplierDues(profile)
  const showTotals = can.viewOrgTotals(profile)
  const [side, setSide] = useState<PartyType>('customer')
  const [sortBy, setSortBy] = useState<'age' | 'amount'>(org.pendingSortBy ?? 'age')

  const money = (p: Paise) => formatMoney(p, org.currencySymbol)
  const forCustomers = side === 'customer'

  const rows = useMemo(() => {
    const docs = forCustomers ? invoices : purchases
    return parties
      .filter((p) => p.type === side || p.type === 'both')
      .map((party) => {
        const balance = Math.abs(balanceOf(party.id))
        const open = docs.filter(
          (d) => d.partyId === party.id && d.grandTotal - d.amountPaid > 0,
        )
        const oldest = open.length ? Math.min(...open.map((d) => d.date)) : null
        return {
          party,
          balance,
          billCount: open.length,
          oldestDays: oldest ? Math.floor((Date.now() - oldest) / 86_400_000) : null,
          bucket: oldest ? bucketFor(oldest) : '0-30',
        }
      })
      .filter((r) => r.balance > 0)
      .sort((a, b) =>
        sortBy === 'age'
          ? (b.oldestDays ?? 0) - (a.oldestDays ?? 0)
          : b.balance - a.balance,
      )
  }, [parties, invoices, purchases, side, sortBy, balanceOf, forCustomers])

  /** Bucketed by the age of each party's oldest open bill. */
  const aging: Aging = useMemo(() => {
    const out = emptyAging()
    for (const r of rows) out[r.bucket as keyof Aging] += r.balance
    return out
  }, [rows])

  const total = rows.reduce((s, r) => s + r.balance, 0)
  const over90 = aging['90+']

  return (
    <div>
      {isAdmin && (
        <div className="bg-app px-4 pt-3">
          <Segmented<PartyType>
            value={side}
            onChange={setSide}
            options={[
              { value: 'customer', label: t('pending.fromCustomers') },
              { value: 'supplier', label: t('pending.toSuppliers') },
            ]}
          />
        </div>
      )}

      <div className="px-4 py-4">
        <div className="text-[12px] tracking-wide text-ink-3 uppercase">
          {forCustomers ? t('pending.fromCustomers') : t('pending.toSuppliers')}
        </div>

        {showTotals ? (
          <>
            <div className="flex items-baseline gap-3">
              <span className="cond tabular text-[30px] font-bold text-ink">{money(total)}</span>
              {over90 > 0 && (
                <span className="tabular text-[14px]" style={{ color: 'var(--bad)' }}>
                  {money(over90)} {t('pending.over90')}
                </span>
              )}
            </div>
            <div className="text-[13px] text-ink-2">
              {t('pending.across')} {rows.length}{' '}
              {rows.length === 1
                ? forCustomers
                  ? 'customer'
                  : 'supplier'
                : forCustomers
                  ? 'customers'
                  : 'suppliers'}
            </div>

            <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-sunken">
              {AGING_BUCKETS.map((b) => {
                const pct = total > 0 ? (aging[b] / total) * 100 : 0
                if (pct <= 0) return null
                return (
                  <span key={b} style={{ width: `${pct}%`, background: BUCKET_COLOR[b] }} />
                )
              })}
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] text-ink-3">
              {AGING_BUCKETS.map((b) => (
                <span key={b}>
                  {b} · <span className="tabular">{money(aging[b])}</span>
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="text-[13px] text-ink-2">
            {t('pending.noTotalHere')}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between border-y border-hairline bg-app px-4 py-2">
        <span className="text-[12px] text-ink-3">
          {sortBy === 'age' ? t('pending.oldestFirst') : t('pending.largestFirst')}
        </span>
        <button
          onClick={() => setSortBy(sortBy === 'age' ? 'amount' : 'age')}
          className="text-[13px] text-accent"
        >
          Sort by {sortBy === 'age' ? 'amount' : 'age'}
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="p-4">
          <Empty
            title={t('pending.nothing')}
            hint={forCustomers ? 'Every customer is settled up.' : 'You owe nobody right now.'}
          />
        </div>
      ) : (
        rows.map((r) => (
          <div
            key={r.party.id}
            onClick={() => navigate(`/parties/${r.party.id}`)}
            className="relative flex cursor-pointer items-center justify-between gap-3 border-b border-hairline bg-surface px-4 py-3.5 active:bg-sunken"
          >
            <span
              className="absolute top-0 bottom-0 left-0 w-1"
              style={{ background: BUCKET_COLOR[r.bucket] }}
            />
            <div className="min-w-0">
              <div className="truncate text-[15px] font-medium text-ink">{r.party.name}</div>
              <div className="text-[13px] text-ink-2">
                {r.oldestDays !== null
                  ? `${t('pending.oldestBill')} ${r.oldestDays} ${t('pending.days')} · ${r.billCount} bill${r.billCount === 1 ? '' : 's'}`
                  : r.party.phone}
              </div>
            </div>
            <span className="tabular shrink-0 text-[16px] font-medium text-ink">
              {money(r.balance)}
            </span>
          </div>
        ))
      )}
    </div>
  )
}
