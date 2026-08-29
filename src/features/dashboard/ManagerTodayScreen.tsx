/**
 * The manager's home: four actions and their own day.
 *
 * Deliberately not a dashboard. Shop totals sit with the owner, so this shows
 * only what this person handled -- which is also the honest thing to show,
 * since it is the part they can verify themselves.
 */
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatMoney } from '../../lib/money'
import { useApp, useDateLocale, useT } from '../../store'

export default function ManagerTodayScreen() {
  const navigate = useNavigate()
  const t = useT()
  const locale = useDateLocale()
  const org = useApp((s) => s.org)
  const profile = useApp((s) => s.profile)
  const invoices = useApp((s) => s.invoices)

  const mine = useMemo(() => {
    const startOfDay = new Date()
    startOfDay.setHours(0, 0, 0, 0)
    const todays = invoices.filter(
      (i) => i.createdBy === profile?.uid && i.date >= startOfDay.getTime(),
    )
    return {
      bills: todays.length,
      collected: todays.reduce((s, i) => s + i.amountPaid, 0),
    }
  }, [invoices, profile?.uid])

  const actions = [
    { to: '/bill', icon: '↓', title: t('bill.newSale'), sub: t('mgr.saleSub'), color: 'var(--flow-in)' },
    { to: '/purchase', icon: '↑', title: t('bill.newPurchase'), sub: t('mgr.purchaseSub'), color: 'var(--flow-out)' },
    { to: '/pending', icon: '₹', title: t('mgr.takePayment'), sub: t('mgr.takePaymentSub'), color: 'var(--accent)' },
    { to: '/stock', icon: '▦', title: t('mgr.checkStock'), sub: t('mgr.checkStockSub'), color: 'var(--text-2)' },
    { to: '/stock/new', icon: '+', title: t('mgr.addProduct'), sub: t('mgr.addProductSub'), color: 'var(--brand-deep)' },
  ]

  return (
    <div className="space-y-3 p-4">
      <div>
        <div className="cond text-[20px] font-bold text-ink">{profile?.displayName}</div>
        <div className="text-[13px] text-ink-2">
          {t('dash.manager')} · {org.name} ·{' '}
          {new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
        </div>
      </div>

      {actions.map((a) => (
        <button
          key={a.to}
          onClick={() => navigate(a.to)}
          className="card flex w-full items-center gap-3.5 p-4 text-left active:scale-[0.99]"
        >
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[18px] font-bold text-white"
            style={{ background: a.color }}
          >
            {a.icon}
          </span>
          <span className="min-w-0">
            <span className="block text-[16px] font-medium text-ink">{a.title}</span>
            <span className="block text-[13px] text-ink-2">{a.sub}</span>
          </span>
        </button>
      ))}

      <div className="card p-4">
        <div className="mb-2 text-[11px] tracking-wide text-ink-3 uppercase">{t('mgr.myDay')}</div>
        <div className="flex justify-between py-1 text-[14px]">
          <span className="text-ink-2">{t('mgr.billsMade')}</span>
          <span className="tabular font-medium text-ink">{mine.bills}</span>
        </div>
        <div className="flex justify-between py-1 text-[14px]">
          <span className="text-ink-2">{t('mgr.collected')}</span>
          <span className="tabular font-medium text-ink">
            {formatMoney(mine.collected, org.currencySymbol)}
          </span>
        </div>
        <p className="mt-2 text-[12px] text-ink-3">
          {t('mgr.onlyYours')}
        </p>
      </div>
    </div>
  )
}
