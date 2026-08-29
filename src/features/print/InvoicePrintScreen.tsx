/**
 * A4, black on white, no tokens.
 *
 * The multi-size line prints as ONE row -- the size run is part of the
 * description, so a four-size line stays one number the customer can check
 * against the bundle in front of them.
 *
 * Two layouts: a statutory GST tax invoice, and a plain bill with no GSTIN,
 * no HSN column, no tax split and no place of supply. Which one is used follows
 * the invoiceTemplate setting, or the GST toggle when that is set to auto.
 */
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Empty } from '../../components/ui'
import { amountInWords, formatMoneyExact } from '../../lib/money'
import { useApp } from '../../store'
import type { LineGroup, PurchaseBill, SaleInvoice } from '../../data/schema'

/**
 * Serves both directions. A sale prints as the customer's tax invoice; a
 * purchase is the supplier's bill as we recorded it, so it prints as a plain
 * record -- we are not issuing a tax invoice to ourselves.
 */
export default function InvoicePrintScreen({
  kind = 'sale',
}: {
  kind?: 'sale' | 'purchase'
}) {
  const { id } = useParams()
  const navigate = useNavigate()
  const org = useApp((s) => s.org)
  const invoices = useApp((s) => s.invoices)
  const purchases = useApp((s) => s.purchases)
  const parties = useApp((s) => s.parties)

  const isSale = kind === 'sale'
  const doc = isSale
    ? invoices.find((i) => i.id === id)
    : purchases.find((b) => b.id === id)

  if (!doc) {
    return (
      <div className="p-4">
        <Empty
          title={isSale ? 'Bill not found' : 'Purchase bill not found'}
          hint="It may not have synced to this device yet."
        />
      </div>
    )
  }

  const invoice = doc as SaleInvoice
  const billNo = isSale
    ? (doc as SaleInvoice).invoiceNo
    : (doc as PurchaseBill).billNo
  const supplierBillNo = isSale ? '' : (doc as PurchaseBill).supplierBillNo

  const party = parties.find((p) => p.id === doc.partyId)
  const isGst =
    isSale &&
    (org.invoiceTemplate === 'gst' ||
      (org.invoiceTemplate === 'auto' && org.gstEnabled && doc.taxMode !== 'none'))

  const due = doc.grandTotal - doc.amountPaid

  return (
    <div className="bg-app">
      <div className="no-print flex items-center gap-3 border-b border-hairline bg-surface px-4 py-3">
        <button onClick={() => navigate(-1)} className="text-[15px] text-ink-2">←</button>
        <div className="cond flex-1 text-[17px] font-bold text-ink">#{billNo}</div>
        <Button onClick={() => window.print()}>Print</Button>
      </div>

      <div
        className="print-sheet mx-auto my-4 max-w-[820px] bg-white p-8 text-black"
        style={{ boxShadow: '0 1px 3px rgba(0,0,0,.15)' }}
      >
        <div className="mb-4 text-center">
          <h1 className="text-[18px] font-bold tracking-wide uppercase">
            {isSale ? (isGst ? org.invoiceTitle || 'Tax Invoice' : 'Bill') : 'Purchase Record'}
          </h1>
        </div>

        {/* The shop's own name and address head every bill. */}
        <div className="mb-4 border-b border-black pb-3">
          <div className="text-[17px] font-bold">{org.legalName || org.name}</div>
          <div className="text-[11px]">{org.address}</div>
          {org.phone && <div className="text-[11px]">Phone {org.phone}</div>}
          {isGst && org.gstin && (
            <div className="text-[11px]">
              <strong>GSTIN</strong> {org.gstin}
              {org.stateCode ? ` · State ${org.stateCode}` : ''}
            </div>
          )}
        </div>

        <div className="mb-3 flex justify-between gap-6 text-[11px]">
          <div>
            <div className="mb-0.5 font-bold">{isSale ? 'Billed to' : 'Received from'}</div>
            <div className="text-[13px] font-bold">{doc.partyName}</div>
            {party?.billingAddress && <div>{party.billingAddress}</div>}
            {party?.phone && <div>Phone {party.phone}</div>}
            {isGst && doc.partyGstin && (
              <div>
                <strong>GSTIN</strong> {doc.partyGstin}
              </div>
            )}
          </div>
          <div className="text-right">
            <div>
              <strong>{isGst ? 'Invoice no.' : 'Bill no.'}</strong> {billNo}
            </div>
            {supplierBillNo && (
              <div>
                <strong>Their bill no.</strong> {supplierBillNo}
              </div>
            )}
            <div>
              <strong>Date</strong>{' '}
              {new Date(doc.date).toLocaleDateString('en-GB').replace(/\//g, '-')}
            </div>
            {isGst && (
              <>
                <div>
                  <strong>Place of supply</strong> {invoice.placeOfSupplyState}
                </div>
                <div>
                  <strong>Reverse charge</strong> No
                </div>
              </>
            )}
          </div>
        </div>

        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-y border-black">
              <th className="py-1.5 text-left">#</th>
              <th className="py-1.5 text-left">Description</th>
              {isGst && <th className="py-1.5 text-right">HSN</th>}
              <th className="py-1.5 text-right">Qty</th>
              <th className="py-1.5 text-right">Rate</th>
              {isGst && <th className="py-1.5 text-right">Taxable</th>}
              <th className="py-1.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((line, i) => (
              <tr key={i} className="border-b border-gray-300 align-top">
                <td className="py-1.5">{i + 1}</td>
                <td className="py-1.5">
                  <div className="font-medium">
                    {line.itemName} — {line.colorLabel}
                  </div>
                  {/* The size run is part of the description: one printed row. */}
                  <div className="text-[10px]">{sizeRun(line)}</div>
                </td>
                {isGst && <td className="py-1.5 text-right">{line.hsnSac}</td>}
                <td className="py-1.5 text-right">{line.totalQty}</td>
                <td className="py-1.5 text-right">{formatMoneyExact(line.rate)}</td>
                {isGst && (
                  <td className="py-1.5 text-right">{formatMoneyExact(line.taxableAmount)}</td>
                )}
                <td className="py-1.5 text-right">{formatMoneyExact(line.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {isGst && <HsnSummary lines={doc.lines} taxMode={doc.taxMode} />}

        <div className="mt-4 flex justify-between gap-6">
          <div className="max-w-[55%] text-[11px]">
            <div className="font-bold">Amount in words</div>
            <div>{amountInWords(doc.grandTotal)}</div>
            {org.invoiceTerms && <div className="mt-3 text-[10px]">{org.invoiceTerms}</div>}
            <div className="mt-3 text-[10px]">Goods once sold will not be taken back.</div>
          </div>

          <div className="min-w-[220px] text-[11px]">
            <Line label={isGst ? 'Taxable value' : 'Sub total'} value={formatMoneyExact(doc.subTotal)} />
            {isGst && doc.cgst > 0 && (
              <>
                <Line label="CGST" value={formatMoneyExact(doc.cgst)} />
                <Line label="SGST" value={formatMoneyExact(doc.sgst)} />
              </>
            )}
            {isGst && doc.igst > 0 && <Line label="IGST" value={formatMoneyExact(doc.igst)} />}
            {doc.roundOff !== 0 && (
              <Line
                label="Round off"
                value={`${doc.roundOff < 0 ? '−' : ''}${formatMoneyExact(doc.roundOff)}`}
              />
            )}
            <div className="mt-1 flex justify-between border-y border-black py-1.5 text-[14px] font-bold">
              <span>Total</span>
              <span>
                {org.currencySymbol}
                {formatMoneyExact(doc.grandTotal)}
              </span>
            </div>
            {doc.amountPaid > 0 && (
              <Line label="Paid" value={formatMoneyExact(doc.amountPaid)} />
            )}
            {due > 0 && <Line label="Balance due" value={formatMoneyExact(due)} bold />}
          </div>
        </div>

        <div className="mt-10 text-right text-[11px]">
          <div>For {org.legalName || org.name}</div>
          <div className="mt-8 border-t border-black pt-1 inline-block">Authorised signatory</div>
        </div>
      </div>
    </div>
  )
}

/** "S:2  M:2  L:2  XL:2" -- what the customer counts against the bundle. */
function sizeRun(line: LineGroup): string {
  return line.sizes.map((s) => `${s.label}:${s.qty}`).join('  ')
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between py-0.5 ${bold ? 'font-bold' : ''}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  )
}

/** Statutory: tax grouped by HSN code, not just one total. */
function HsnSummary({ lines, taxMode }: { lines: LineGroup[]; taxMode: SaleInvoice['taxMode'] }) {
  const byHsn = new Map<string, { taxable: number; tax: number }>()
  for (const l of lines) {
    const key = l.hsnSac || '—'
    const prev = byHsn.get(key) ?? { taxable: 0, tax: 0 }
    byHsn.set(key, { taxable: prev.taxable + l.taxableAmount, tax: prev.tax + l.taxAmount })
  }
  if (byHsn.size === 0) return null
  const split = taxMode === 'cgst_sgst'

  return (
    <table className="mt-4 w-full border-collapse text-[10px]">
      <thead>
        <tr className="border-y border-black">
          <th className="py-1 text-left">HSN</th>
          <th className="py-1 text-right">Taxable</th>
          {split ? (
            <>
              <th className="py-1 text-right">CGST</th>
              <th className="py-1 text-right">SGST</th>
            </>
          ) : (
            <th className="py-1 text-right">IGST</th>
          )}
        </tr>
      </thead>
      <tbody>
        {[...byHsn.entries()].map(([hsn, v]) => {
          const half = Math.round(v.tax / 2)
          return (
            <tr key={hsn} className="border-b border-gray-300">
              <td className="py-1">{hsn}</td>
              <td className="py-1 text-right">{formatMoneyExact(v.taxable)}</td>
              {split ? (
                <>
                  <td className="py-1 text-right">{formatMoneyExact(half)}</td>
                  <td className="py-1 text-right">{formatMoneyExact(v.tax - half)}</td>
                </>
              ) : (
                <td className="py-1 text-right">{formatMoneyExact(v.tax)}</td>
              )}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
