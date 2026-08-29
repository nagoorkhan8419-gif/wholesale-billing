/**
 * Ranked, not gridded.
 *
 * 1. Receivable and payable together -- the only number that changes what the
 *    owner does in the next hour, and either alone is misleading.
 * 2. Cash in hand and month profit -- cash is checkable against the drawer,
 *    which is why owners trust it.
 * 3. Low/out stock -- an alert, not a metric; the one card allowed to shout.
 * 4. Stock value with dead stock beside it -- value alone flatters.
 * 5. Month table and collection speed -- trend, not action. Below the fold.
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatMoney } from '../../lib/money'
import { cashInHand } from '../../data/accounts'
import { lowStock, stockValue } from '../../data/items'
import { monthKeyOf } from '../../data/base'
import {
  emptyMonth,
  grossProfit,
  marginPct,
  netProfit,
  recentMonthKeys,
  watchMonthlyRollups,
} from '../../data/rollups'
import { labelForSlug, splitVariantKey } from '../../lib/variants'
import { useApp, useCostOf, useDateLocale, useT } from '../../store'
import type { MonthlyRollup, Paise } from '../../data/schema'

export default function DashboardScreen() {
  const navigate = useNavigate()
  const t = useT()
  const locale = useDateLocale()
  const org = useApp((s) => s.org)
  const profile = useApp((s) => s.profile)
  const items = useApp((s) => s.items)
  const parties = useApp((s) => s.parties)
  const balances = useApp((s) => s.balances)
  const invoices = useApp((s) => s.invoices)
  const purchases = useApp((s) => s.purchases)
  const accounts = useApp((s) => s.accounts)
  const accountBalances = useApp((s) => s.accountBalances)
  const costOf = useCostOf()

  const cards = org.dashboardCards ?? {}
  const monthKeys = useMemo(() => recentMonthKeys(12), [])
  const [rollups, setRollups] = useState<Map<string, MonthlyRollup>>(new Map())

  useEffect(() => watchMonthlyRollups(monthKeys, setRollups), [monthKeys])

  const money = (p: Paise) => formatMoney(p, org.currencySymbol)
  const thisMonth = rollups.get(monthKeyOf()) ?? emptyMonth(monthKeyOf())
  const lastMonth = rollups.get(monthKeys[1]) ?? emptyMonth(monthKeys[1] ?? '')

  const receivable = balances.filter((b) => b.balance > 0).reduce((s, b) => s + b.balance, 0)
  const payable = Math.abs(
    balances.filter((b) => b.balance < 0).reduce((s, b) => s + b.balance, 0),
  )

  const over90 = useMemo(() => {
    const cutoff = Date.now() - 90 * 86_400_000
    const late = new Set(
      invoices.filter((i) => i.grandTotal - i.amountPaid > 0 && i.date < cutoff).map((i) => i.partyId),
    )
    return balances
      .filter((b) => b.balance > 0 && late.has(b.partyId))
      .reduce((s, b) => s + b.balance, 0)
  }, [invoices, balances])

  const payableOver90 = useMemo(() => {
    const cutoff = Date.now() - 90 * 86_400_000
    const late = new Set(
      purchases.filter((p) => p.grandTotal - p.amountPaid > 0 && p.date < cutoff).map((p) => p.partyId),
    )
    return Math.abs(
      balances.filter((b) => b.balance < 0 && late.has(b.partyId)).reduce((s, b) => s + b.balance, 0),
    )
  }, [purchases, balances])

  const low = useMemo(() => lowStock(items), [items])
  const outCount = useMemo(
    () => items.reduce((n, i) => n + Object.values(i.stock ?? {}).filter((v) => v <= 0).length, 0),
    [items],
  )
  const value = useMemo(() => stockValue(items, costOf), [items, costOf])
  const totalPcs = items.reduce((s, i) => s + (i.stockOnHand ?? 0), 0)

  /** Stock in combinations nothing has sold from in 90 days. */
  const dead = useMemo(() => {
    const cutoff = Date.now() - 90 * 86_400_000
    const soldRecently = new Set<string>()
    for (const inv of invoices) {
      if (inv.date < cutoff) continue
      for (const line of inv.lines) {
        for (const s of line.sizes) soldRecently.add(`${line.itemId}:${line.colorSlug}__${s.slug}`)
      }
    }
    let pcs = 0
    let worth = 0
    for (const item of items) {
      for (const [key, qty] of Object.entries(item.stock ?? {})) {
        if (qty > 0 && !soldRecently.has(`${item.id}:${key}`)) {
          pcs += qty
          worth += qty * costOf(item.id, key)
        }
      }
    }
    return { pcs, worth }
  }, [items, invoices, costOf])

  /**
   * Days sales outstanding: receivable measured against the month's selling
   * pace. Not a per-bill stopwatch -- it answers "is the business getting
   * slower to get paid", which is the question the card is for.
   */
  const collectionDays = useMemo(() => {
    if (thisMonth.salesTotal <= 0) return null
    const daysInMonth = new Date().getDate()
    return Math.round((receivable / thisMonth.salesTotal) * daysInMonth)
  }, [receivable, thisMonth.salesTotal])

  /** One customer holding most of the receivable is a risk no other card shows. */
  const concentration = useMemo(() => {
    const top = balances
      .filter((b) => b.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 3)
    const sum = top.reduce((s, b) => s + b.balance, 0)
    const share = receivable > 0 ? (sum / receivable) * 100 : 0
    const names = top
      .map((b) => parties.find((p) => p.id === b.partyId)?.name)
      .filter(Boolean)
      .join(', ')
    return { share, names, sum }
  }, [balances, receivable, parties])

  const cash = cashInHand(accounts, accountBalances)
  const firstLow = low[0]

  return (
    <div className="space-y-3 p-4 pb-8">
      <div>
        <div className="cond text-[20px] font-bold text-ink">{profile?.displayName}</div>
        <div className="text-[13px] text-ink-2">
          {t('dash.owner')} ·{' '}
          {new Date().toLocaleDateString(locale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </div>
      </div>

      {/*
        * The owner can do everything a manager can. These used to live only on
        * the manager's home, which meant the owner had no one-tap way to take a
        * payment -- the single most common counter action.
        */}
      <div className="grid grid-cols-2 gap-2">
        <QuickAction to="/bill" label={t('bill.newSale')} icon="↓" color="var(--flow-in)" onGo={navigate} />
        <QuickAction to="/purchase" label={t('bill.newPurchase')} icon="↑" color="var(--flow-out)" onGo={navigate} />
        <QuickAction to="/pending" label={t('mgr.takePayment')} icon="₹" color="var(--accent)" onGo={navigate} />
        <QuickAction to="/stock/new" label={t('mgr.addProduct')} icon="+" color="var(--brand-deep)" onGo={navigate} />
      </div>

      {cards.receivablePayable !== false && (
        <div className="card p-4">
          <div className="grid grid-cols-2 gap-4">
            <Stat
              label={t('dash.receivable')}
              value={money(receivable)}
              sub={over90 > 0 ? `${money(over90)} over 90d` : undefined}
              subColor="var(--bad)"
              onClick={() => navigate('/pending')}
            />
            <Stat
              label={t('dash.payable')}
              value={money(payable)}
              sub={payableOver90 > 0 ? `${money(payableOver90)} over 90d` : undefined}
              subColor="var(--flow-out)"
              onClick={() => navigate('/pending')}
            />
          </div>
          <div className="mt-3 flex justify-between border-t border-hairline pt-3">
            <span className="text-[13px] text-ink-2">{t('dash.netPosition')}</span>
            <span
              className="tabular text-[15px] font-medium"
              style={{ color: receivable - payable >= 0 ? 'var(--flow-in)' : 'var(--flow-out)' }}
            >
              {receivable - payable >= 0 ? '+' : '−'}
              {money(Math.abs(receivable - payable))}
            </span>
          </div>
        </div>
      )}

      {cards.cashAndProfit !== false && (
        <div className="grid grid-cols-2 gap-3">
          <div className="card p-4" onClick={() => navigate('/accounts')}>
            <Stat label={t('dash.cashInHand')} value={money(cash)} />
          </div>
          <div className="card p-4">
            <Stat
              label={t('dash.monthProfit')}
              value={money(netProfit(thisMonth))}
              sub={`${t('dash.margin')} ${marginPct(thisMonth).toFixed(1)}%`}
            />
          </div>
        </div>
      )}

      {cards.lowStock !== false && (low.length > 0 || outCount > 0) && (
        <div
          className="rounded-xl p-4"
          style={{ background: 'var(--warn-wash)', color: 'var(--warn)' }}
          onClick={() => navigate('/stock')}
        >
          <div className="text-[15px] font-medium">
            {low.length} {t('dash.lowOut')}, {outCount} {t('dash.outCount')}
          </div>
          {firstLow && (
            <div className="mt-0.5 text-[13px] opacity-90">
              {firstLow.itemName} {describeVariant(items, firstLow.itemId, firstLow.variantKey)} —{' '}
              {firstLow.now} left
            </div>
          )}
        </div>
      )}

      {cards.stockValue !== false && (
        <div className="grid grid-cols-2 gap-3">
          <div className="card p-4" onClick={() => navigate('/stock')}>
            <Stat
              label={t('dash.stockValue')}
              value={money(value)}
              sub={`${totalPcs.toLocaleString('en-IN')} pcs · at cost`}
            />
          </div>
          {cards.deadStock !== false && (
            <div className="card p-4">
              <Stat
                label={t('dash.dead90')}
                value={money(dead.worth)}
                sub={`${dead.pcs.toLocaleString('en-IN')} pcs`}
              />
            </div>
          )}
        </div>
      )}

      {cards.concentrationRisk !== false && concentration.share > 40 && (
        <div className="card p-4">
          <Stat
            label={t('dash.concentration')}
            value={`${concentration.share.toFixed(0)}%`}
            sub={`of receivable sits with ${concentration.names}`}
          />
        </div>
      )}

      {cards.monthTable !== false && (
        <div className="card p-4">
          <div className="mb-2 text-[11px] tracking-wide text-ink-3 uppercase">
            {t('dash.thisMonth')}
          </div>
          <MonthRow label={t('dash.sales')} now={thisMonth.salesTotal} then={lastMonth.salesTotal} money={money} />
          <MonthRow label={t('dash.purchases')} now={thisMonth.purchaseTotal} then={lastMonth.purchaseTotal} money={money} />
          <MonthRow label={t('dash.expenses')} now={thisMonth.expensesTotal} then={lastMonth.expensesTotal} money={money} />
          <MonthRow label={t('dash.collected')} now={thisMonth.paymentsIn} then={lastMonth.paymentsIn} money={money} />
          <MonthRow label={t('dash.grossProfit')} now={grossProfit(thisMonth)} then={grossProfit(lastMonth)} money={money} />
        </div>
      )}

      {cards.collectionSpeed !== false && collectionDays !== null && (
        <div className="card p-4">
          <Stat
            label={t('dash.collectionSpeed')}
            value={`${collectionDays} days`}
            sub="average time a bill takes to get paid"
          />
        </div>
      )}
    </div>
  )
}

function describeVariant(
  items: { id: string; colors: string[]; sizes: string[] }[],
  itemId: string,
  key: string,
): string {
  const item = items.find((i) => i.id === itemId)
  if (!item) return key
  const { color, size } = splitVariantKey(key)
  return `${labelForSlug(item.colors, color)} ${labelForSlug(item.sizes, size)}`
}

function QuickAction({
  to,
  label,
  icon,
  color,
  onGo,
}: {
  to: string
  label: string
  icon: string
  color: string
  onGo: (to: string) => void
}) {
  return (
    <button
      onClick={() => onGo(to)}
      className="card flex items-center gap-2.5 px-3 py-2.5 text-left active:scale-[0.99]"
    >
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[14px] font-bold text-white"
        style={{ background: color }}
      >
        {icon}
      </span>
      <span className="min-w-0 truncate text-[13px] font-medium text-ink">{label}</span>
    </button>
  )
}

function Stat({
  label,
  value,
  sub,
  subColor,
  onClick,
}: {
  label: string
  value: string
  sub?: string
  subColor?: string
  onClick?: () => void
}) {
  return (
    <div onClick={onClick} className={onClick ? 'cursor-pointer' : ''}>
      <div className="text-[11px] tracking-wide text-ink-3 uppercase">{label}</div>
      <div className="cond tabular text-[24px] font-bold text-ink">{value}</div>
      {sub && (
        <div className="tabular text-[12px]" style={{ color: subColor ?? 'var(--text-2)' }}>
          {sub}
        </div>
      )}
    </div>
  )
}

function MonthRow({
  label,
  now,
  then,
  money,
}: {
  label: string
  now: number
  then: number
  money: (p: number) => string
}) {
  const delta = then > 0 ? ((now - then) / then) * 100 : null
  return (
    <div className="flex items-center justify-between py-1.5 text-[14px]">
      <span className="text-ink-2">{label}</span>
      <span className="flex items-baseline gap-2">
        <span className="tabular font-medium text-ink">{money(now)}</span>
        {delta !== null && Math.abs(delta) >= 1 && (
          <span
            className="tabular text-[12px]"
            style={{ color: delta >= 0 ? 'var(--flow-in)' : 'var(--flow-out)' }}
          >
            {delta >= 0 ? '+' : ''}
            {delta.toFixed(0)}%
          </span>
        )}
      </span>
    </div>
  )
}
