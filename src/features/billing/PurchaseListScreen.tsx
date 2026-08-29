import { useNavigate } from 'react-router-dom'
import { Button, Empty } from '../../components/ui'
import { formatMoney } from '../../lib/money'
import { useApp } from '../../store'

/** The purchase mirror of the sales list, in the outward flow colour. */
export default function PurchaseListScreen() {
  const navigate = useNavigate()
  const org = useApp((s) => s.org)
  const purchases = useApp((s) => s.purchases)
  const money = (p: number) => formatMoney(p, org.currencySymbol)

  return (
    <div>
      {purchases.length === 0 ? (
        <div className="p-4">
          <Empty
            title="No purchase bills yet"
            hint="Record what arrives, so stock and what you owe stay right."
            action={<Button variant="flow-out" onClick={() => navigate('/purchase')}>New purchase bill</Button>}
          />
        </div>
      ) : (
        purchases.map((bill) => {
          const due = bill.grandTotal - bill.amountPaid
          return (
            <div
              key={bill.id}
              onClick={() => navigate(`/purchases/${bill.id}`)}
              className="relative flex cursor-pointer items-start justify-between gap-3 border-b border-hairline bg-surface px-4 py-3.5 active:bg-sunken"
            >
              <span
                className="absolute top-0 bottom-0 left-0 w-1"
                style={{ background: due > 0 ? 'var(--flow-out)' : 'var(--ok)' }}
              />
              <div className="min-w-0">
                <div className="truncate text-[15px] font-medium text-ink">{bill.partyName}</div>
                <div className="text-[13px] text-ink-2">
                  {bill.billNo}
                  {bill.supplierBillNo ? ` · their #${bill.supplierBillNo}` : ''} ·{' '}
                  {bill.lines.reduce((s, l) => s + l.totalQty, 0)} pcs
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="tabular text-[15px] font-medium text-ink">
                  {money(bill.grandTotal)}
                </div>
                <div
                  className="tabular text-[13px]"
                  style={{ color: due > 0 ? 'var(--flow-out)' : 'var(--ok)' }}
                >
                  {due > 0 ? `${money(due)} to pay` : 'paid'}
                </div>
              </div>
            </div>
          )
        })
      )}

      <div className="px-4 py-4">
        <Button className="w-full" variant="flow-out" onClick={() => navigate('/purchase')}>
          + New purchase bill
        </Button>
      </div>
    </div>
  )
}
