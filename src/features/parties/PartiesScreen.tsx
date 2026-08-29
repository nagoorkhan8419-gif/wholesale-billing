import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Empty, Input, Segmented } from '../../components/ui'
import { formatMoney } from '../../lib/money'
import { can } from '../../data/users'
import { useApp, useBalanceOf, useT } from '../../store'
import type { PartyType } from '../../data/schema'

export default function PartiesScreen() {
  const navigate = useNavigate()
  const t = useT()
  const org = useApp((s) => s.org)
  const parties = useApp((s) => s.parties)
  const profile = useApp((s) => s.profile)
  const balanceOf = useBalanceOf()
  const [tab, setTab] = useState<PartyType>('customer')
  const [q, setQ] = useState('')

  // A manager has no supplier tab at all -- the screen is smaller, not locked.
  const canSeeSuppliers = can.viewSupplierDues(profile)

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return parties
      .filter((p) => p.type === tab || p.type === 'both')
      .filter(
        (p) =>
          !needle ||
          p.name.toLowerCase().includes(needle) ||
          p.phone.replace(/\D/g, '').includes(needle.replace(/\D/g, '')),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [parties, tab, q])

  const counts = {
    customer: parties.filter((p) => p.type === 'customer' || p.type === 'both').length,
    supplier: parties.filter((p) => p.type === 'supplier' || p.type === 'both').length,
  }

  return (
    <div>
      <div className="space-y-2 bg-app px-4 pt-3 pb-2">
        {canSeeSuppliers && (
          <Segmented<PartyType>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'customer', label: `${t('party.customers')} ${counts.customer}` },
              { value: 'supplier', label: `${t('party.suppliers')} ${counts.supplier}` },
            ]}
          />
        )}
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('party.searchPlaceholder')} />
      </div>

      {list.length === 0 ? (
        <div className="p-4">
          <Empty
            title={`No ${tab}s yet`}
            hint="Add them one by one, or bring your whole list in from a sheet."
            action={
              <div className="flex gap-2">
                <Button onClick={() => navigate(`/parties/new?type=${tab}`)}>Add {tab}</Button>
                <Button variant="ghost" onClick={() => navigate('/import')}>
                  Import sheet
                </Button>
              </div>
            }
          />
        </div>
      ) : (
        list.map((p) => {
          const bal = Math.abs(balanceOf(p.id))
          return (
            <div
              key={p.id}
              onClick={() => navigate(`/parties/${p.id}`)}
              className="flex cursor-pointer items-center justify-between gap-3 border-b border-hairline bg-surface px-4 py-3.5 active:bg-sunken"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-medium"
                  style={{ background: 'var(--bg-sunken)', color: 'var(--text-2)' }}
                >
                  {p.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-medium text-ink">{p.name}</div>
                  <div className="truncate text-[13px] text-ink-2">
                    {p.phone}
                    {p.billingAddress ? ` · ${p.billingAddress}` : ''}
                  </div>
                </div>
              </div>
              {bal > 0 && (
                <span className="tabular shrink-0 text-[15px] font-medium text-ink">
                  {formatMoney(bal, org.currencySymbol)}
                </span>
              )}
            </div>
          )
        })
      )}

      <div className="px-4 py-4">
        <Button className="w-full" variant="ghost" onClick={() => navigate(`/parties/new?type=${tab}`)}>
          + Add {tab}
        </Button>
      </div>
    </div>
  )
}
