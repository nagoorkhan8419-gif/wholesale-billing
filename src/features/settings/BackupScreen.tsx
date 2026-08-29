/**
 * A free tier is not a backup.
 *
 * Everything here is synced to Firestore, but an account can be lost, a project
 * can be deleted, and a provider's terms can change. This exports the whole
 * dataset as JSON the owner keeps, plus CSVs anyone can open in a spreadsheet
 * without this app existing.
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, SectionLabel } from '../../components/ui'
import { formatMoney } from '../../lib/money'
import { stockValue } from '../../data/items'
import { slugSegment } from '../../lib/variants'
import { useApp, useCostOf } from '../../store'
import {
  backupIsStale,
  canShareFiles,
  daysSinceBackup,
  downloadFile,
  shareFile,
} from '../../lib/backup'

export default function BackupScreen() {
  const navigate = useNavigate()
  const state = useApp()
  const costOf = useCostOf()
  const [done, setDone] = useState('')

  const shareable = canShareFiles()
  const staleDays = daysSinceBackup()

  /**
   * Prefers the share sheet, so the file can go straight into Google Drive.
   * Falls back to a download where sharing files is unsupported.
   */
  async function save(filename: string, content: string, type: string) {
    if (shareable) {
      const outcome = await shareFile(filename, content, type, state.org.name)
      if (outcome === 'cancelled') return setDone('')
      setDone(
        outcome === 'shared'
          ? `Sent ${filename} — pick Drive to keep it in the cloud.`
          : `Saved ${filename} to this device.`,
      )
      return
    }
    downloadFile(filename, content, type)
    setDone(`Saved ${filename} to this device.`)
  }

  const stamp = new Date().toISOString().slice(0, 10)

  function exportJson() {
    save(
      `${slugSegment(state.org.name)}-backup-${stamp}.json`,
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          org: state.org,
          items: state.items,
          parties: state.parties,
          balances: state.balances,
          invoices: state.invoices,
          purchases: state.purchases,
          accounts: state.accounts,
          expenses: state.expenses,
        },
        null,
        2,
      ),
      'application/json',
    )
  }

  function exportStockCsv() {
    const rows = [['sku', 'product', 'colour', 'size', 'qty', 'rate']]
    for (const item of state.items) {
      for (const color of item.colors) {
        for (const size of item.sizes) {
          const qty = item.stock?.[`${slugSegment(color)}__${slugSegment(size)}`] ?? 0
          rows.push([item.sku, item.name, color, size, String(qty), String(item.salePrice / 100)])
        }
      }
    }
    save(`stock-${stamp}.csv`, toCsv(rows), 'text/csv')
  }

  function exportPartiesCsv() {
    const balance = new Map(state.balances.map((b) => [b.partyId, b.balance]))
    const rows = [['name', 'phone', 'address', 'type', 'gstin', 'balance']]
    for (const p of state.parties) {
      rows.push([
        p.name,
        p.phone,
        p.billingAddress,
        p.type,
        p.gstin,
        String((balance.get(p.id) ?? 0) / 100),
      ])
    }
    save(`parties-${stamp}.csv`, toCsv(rows), 'text/csv')
  }

  function exportBillsCsv() {
    const rows = [['bill_no', 'date', 'party', 'pcs', 'total', 'paid', 'due']]
    for (const inv of state.invoices) {
      rows.push([
        inv.invoiceNo,
        new Date(inv.date).toISOString().slice(0, 10),
        inv.partyName,
        String(inv.lines.reduce((s, l) => s + l.totalQty, 0)),
        String(inv.grandTotal / 100),
        String(inv.amountPaid / 100),
        String((inv.grandTotal - inv.amountPaid) / 100),
      ])
    }
    save(`sales-${stamp}.csv`, toCsv(rows), 'text/csv')
  }

  const pendingWrites = state.sync !== 'synced'

  return (
    <div className="pb-8">
      <div className="flex items-center gap-3 border-b border-hairline bg-surface px-4 py-3">
        <button onClick={() => navigate(-1)} className="text-[15px] text-ink-2">←</button>
        <div className="cond flex-1 text-[17px] font-bold text-ink">Backup &amp; export</div>
      </div>

      {pendingWrites && (
        <div
          className="px-4 py-2.5 text-[13px]"
          style={{ background: 'var(--offline-wash)', color: 'var(--offline)' }}
        >
          Some bills have not uploaded yet. They are included in this export, but connect
          to the internet so the cloud copy catches up too.
        </div>
      )}

      {backupIsStale() && (
        <div
          className="px-4 py-2.5 text-[13px]"
          style={{ background: 'var(--warn-wash)', color: 'var(--warn)' }}
        >
          {staleDays === null
            ? 'You have never taken a backup on this device.'
            : `Last backup was ${staleDays} days ago.`}{' '}
          A free cloud plan is not a backup — keep a copy you own.
        </div>
      )}

      <SectionLabel>everything, as one file</SectionLabel>
      <div className="space-y-2 px-4">
        <Button className="w-full" onClick={exportJson}>
          {shareable ? 'Back up to Google Drive' : 'Download full backup (JSON)'}
        </Button>
        <p className="text-[12px] text-ink-3">
          {shareable
            ? 'Opens your phone\'s share sheet — choose Drive (or any app) to keep the file off this device. Every product, party, bill, account and expense.'
            : 'Every product, party, bill, account and expense currently on this device. Keep it somewhere that is not this phone.'}
        </p>
      </div>

      <SectionLabel>spreadsheets</SectionLabel>
      <div className="space-y-2 px-4">
        <Button variant="ghost" className="w-full" onClick={exportStockCsv}>
          Stock by colour &amp; size (CSV)
        </Button>
        <Button variant="ghost" className="w-full" onClick={exportPartiesCsv}>
          Customers &amp; suppliers (CSV)
        </Button>
        <Button variant="ghost" className="w-full" onClick={exportBillsCsv}>
          Sale bills (CSV)
        </Button>
      </div>

      <div className="px-4 pt-4 text-[13px] text-ink-2">
        <div className="flex justify-between py-1">
          <span>Products</span>
          <span className="tabular">{state.items.length}</span>
        </div>
        <div className="flex justify-between py-1">
          <span>Parties</span>
          <span className="tabular">{state.parties.length}</span>
        </div>
        <div className="flex justify-between py-1">
          <span>Sale bills</span>
          <span className="tabular">{state.invoices.length}</span>
        </div>
        <div className="flex justify-between py-1">
          <span>Stock value at cost</span>
          <span className="tabular">
            {formatMoney(stockValue(state.items, costOf), state.org.currencySymbol)}
          </span>
        </div>
      </div>

      {done && <p className="px-4 pt-3 text-[13px] text-ink-2">{done}</p>}
    </div>
  )
}

function toCsv(rows: string[][]): string {
  return rows
    .map((r) =>
      r
        .map((cell) => {
          const v = cell ?? ''
          // Quote anything that could break a column, and double any quotes inside.
          return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
        })
        .join(','),
    )
    .join('\n')
}
