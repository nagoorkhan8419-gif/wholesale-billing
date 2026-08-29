/**
 * One screen, two directions.
 *
 * Sale reads green and pulls down; purchase reads amber, pushes up, and says
 * "cost" where a sale says "rate". Structurally identical so nobody has to
 * learn two screens -- the colour and the arrow carry the difference, and the
 * total bar itself changes colour so a glance at the bottom is enough.
 */
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Segmented, Sheet } from '../../components/ui'
import { formatMoney, toPaise } from '../../lib/money'
import { computeAmounts, computeTotals, resolveTaxMode } from '../../lib/gst'
import { useApp, useBalanceOf, useCostOf, useLineEntryMode, useT, setPrefs } from '../../store'
import { createSaleInvoice, rateFor } from '../../data/invoices'
import { createPurchaseBill } from '../../data/purchases'
import { slugSegment } from '../../lib/variants'
import type { Item, LineEntryMode, Paise, Party, PaymentMode } from '../../data/schema'
import { useLineDraft, type DraftLine } from './useLineDraft'
import SizeRunPad from './SizeRunPad'
import SizeGrid from './SizeGrid'
import ShorthandEntry from './ShorthandEntry'
import { ColorChips, PartyPicker, ProductPicker } from './pickers'

type Direction = 'sale' | 'purchase'

export default function BillScreen({ direction }: { direction: Direction }) {
  const navigate = useNavigate()
  const t = useT()
  const org = useApp((s) => s.org)
  const profile = useApp((s) => s.profile)
  const items = useApp((s) => s.items)
  const parties = useApp((s) => s.parties)
  const invoices = useApp((s) => s.invoices)
  const purchases = useApp((s) => s.purchases)
  const costsReadable = useApp((s) => s.costsReadable)
  const balanceOf = useBalanceOf()
  const costOf = useCostOf()
  const entryMode = useLineEntryMode()

  const isSale = direction === 'sale'
  const flow = isSale ? 'var(--flow-in)' : 'var(--flow-out)'
  const flowWash = isSale ? 'var(--flow-in-wash)' : 'var(--flow-out-wash)'
  const rateWord = isSale ? t('bill.rate') : t('bill.cost')

  const [party, setParty] = useState<Party | null>(null)
  const [partyOpen, setPartyOpen] = useState(false)
  const [lines, setLines] = useState<DraftLine[]>([])
  const [step, setStep] = useState<'entry' | 'review'>('entry')
  const [modeOpen, setModeOpen] = useState(false)
  const [supplierBillNo, setSupplierBillNo] = useState('')

  const draft = useLineDraft(org.oversellPolicy, direction, org.padAutoAdvance)

  /** Products billed most recently, so the picker opens on what is actually sold. */
  const recentIds = useMemo(() => {
    const seen: string[] = []
    for (const inv of invoices) {
      for (const l of inv.lines) {
        if (!seen.includes(l.itemId)) seen.push(l.itemId)
        if (seen.length >= 8) return seen
      }
    }
    return seen
  }, [invoices])

  /** Parties billed most recently -- the same names carry most of the week. */
  const recentParties = useMemo(() => {
    const wanted = isSale ? 'customer' : 'supplier'
    const docs = isSale ? invoices : purchases
    const order: string[] = []
    for (const d of docs) {
      if (!order.includes(d.partyId)) order.push(d.partyId)
      if (order.length >= 6) break
    }
    const eligible = parties.filter((p) => p.type === wanted || p.type === 'both')
    const recent = order
      .map((id) => eligible.find((p) => p.id === id))
      .filter(Boolean) as Party[]
    return [...recent, ...eligible.filter((p) => !order.includes(p.id))].slice(0, 6)
  }, [parties, invoices, purchases, isSale])

  const taxContext = {
    gstEnabled: org.gstEnabled,
    orgStateCode: org.stateCode,
    roundOff: org.roundOff,
  }
  const taxMode = resolveTaxMode({ ...taxContext, partyStateCode: party?.stateCode ?? '' })

  const committed = lines.map((l) =>
    computeAmounts(
      {
        qty: l.totalQty,
        rate: l.rate,
        gstRatePct: l.item.gstRatePct,
        priceInclusive: l.item.priceInclusive,
      },
      taxMode,
    ),
  )
  const draftAmounts = draft.item
    ? computeAmounts(
        {
          qty: draft.totalQty,
          rate: draft.rate,
          gstRatePct: draft.item.gstRatePct,
          priceInclusive: draft.item.priceInclusive,
        },
        taxMode,
      )
    : null
  const totals = computeTotals(
    draftAmounts && draft.totalQty > 0 ? [...committed, draftAmounts] : committed,
    taxMode,
    org.roundOff,
  )

  function addLine() {
    const built = draft.build()
    if (!built) return
    setLines((prev) => [...prev, built])
    draft.reset()
  }

  /** Sale → sale rate with its override cascade. Purchase → last known cost. */
  function defaultRate(item: Item, colorSlug: string): Paise {
    return isSale ? rateFor(item, colorSlug, '') : costOf(item.id, `${colorSlug}__`)
  }

  const money = (p: Paise) => formatMoney(p, org.currencySymbol)

  const addLabel = draft.overSize
    ? `Fix ${draft.overSize.label} to add`
    : draft.totalQty > 0
      ? `${t('bill.addLine')} · ${money(draft.amount)}`
      : t('bill.addLine')

  if (step === 'review') {
    return (
      <ReviewStep
        direction={direction}
        lines={lines}
        totals={totals}
        taxMode={taxMode}
        party={party}
        supplierBillNo={supplierBillNo}
        onBack={() => setStep('entry')}
        onDone={() => navigate(isSale ? '/invoices' : '/purchases')}
      />
    )
  }

  return (
    <div className="flex h-full flex-col">
      {/* Header carries the direction: colour, arrow, and who the bill is with. */}
      <div
        className="no-print flex items-center gap-3 px-4 py-3"
        style={{ background: flowWash }}
      >
        <span
          className="flex h-8 w-8 items-center justify-center rounded-full text-[18px] font-bold"
          style={{ background: flow, color: '#fff' }}
        >
          {isSale ? '↓' : '↑'}
        </span>
        <button
          onClick={() => setPartyOpen(true)}
          className="min-w-0 flex-1 text-left"
          disabled={!party}
        >
          <div className="cond text-[17px] font-bold text-ink">
            {isSale ? t('bill.newSale') : t('bill.newPurchase')}
          </div>
          {party && (
            <div className="truncate text-[13px]" style={{ color: flow }}>
              {party.name}
              {party.phone ? ` · ${party.phone}` : ''} · change
            </div>
          )}
        </button>
        {party && (
          <button onClick={() => setModeOpen(true)} className="text-[13px] text-ink-2">
            {t('bill.entry')}
          </button>
        )}
      </div>

      {!isSale && (
        <div
          className="no-print flex items-center justify-between gap-3 px-4 py-1.5"
          style={{ background: flowWash }}
        >
          <span className="text-[12px] tracking-wide uppercase" style={{ color: flow }}>
            {t('bill.moneyOutStockIn')}
          </span>
          <input
            value={supplierBillNo}
            onChange={(e) => setSupplierBillNo(e.target.value)}
            placeholder={t('bill.supplierBillNo')}
            className="w-40 rounded-md border border-hairline bg-surface px-2 py-1 text-right text-[13px] text-ink outline-none focus:border-accent"
          />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!party ? (
          /*
           * Picking the party is step one and owns the screen. It used to be a
           * link in the header, which the product list and keypad below it
           * completely drowned out -- people simply did not see it.
           */
          <PickPartyFirst
            title={t('bill.whoFor')}
            subtitle={isSale ? t('bill.pickCustomer') : t('bill.pickSupplier')}
            searchLabel={isSale ? t('bill.searchCustomers') : t('bill.searchSuppliers')}
            recentLabel={t('bill.recent')}
            addLabel={isSale ? t('bill.addCustomer') : t('bill.addSupplier')}
            isSale={isSale}
            flow={flow}
            recent={recentParties}
            onOpen={() => setPartyOpen(true)}
            onPick={setParty}
            currencySymbol={org.currencySymbol}
            balanceOf={balanceOf}
            onAdd={() => navigate(`/parties/new?type=${isSale ? 'customer' : 'supplier'}`)}
          />
        ) : !draft.item ? (
          <ProductPicker
            items={items}
            recentIds={recentIds}
            currencySymbol={org.currencySymbol}
            // A sale prices at the rate; a purchase prices at cost. Defaulting a
            // purchase to the sale price would quietly inflate stock value and
            // wipe out the margin on everything bought.
            onPick={(item) => draft.pickItem(item, defaultRate(item, slugSegment(item.colors[0] ?? '')))}
          />
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-hairline bg-surface px-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-[15px] font-medium text-ink">
                  {draft.item.name}
                </div>
                <div className="text-[13px] text-ink-2">
                  {draft.colorLabel}
                  {draft.item.hsnSac ? ` · HSN ${draft.item.hsnSac}` : ''}
                </div>
              </div>
              <button onClick={draft.clearItem} className="text-[13px] text-accent">
                {t('action.change')}
              </button>
            </div>

            <ColorChips
              item={draft.item}
              selected={draft.colorSlug}
              onPick={(color) => draft.pickColor(color, defaultRate(draft.item!, slugSegment(color)))}
            />

            <div className="flex items-center gap-3 border-b border-hairline bg-surface px-4 py-2.5">
              <label className="flex items-center gap-2 text-[13px] text-ink-2">
                {rateWord}
                <input
                  inputMode="decimal"
                  value={draft.rate ? draft.rate / 100 : ''}
                  onChange={(e) => draft.setRate(toPaise(e.target.value))}
                  className="tabular w-24 rounded-md border border-hairline bg-app px-2 py-1.5 text-[15px] text-ink outline-none focus:border-accent"
                />
              </label>
              {/* A size priced differently is lifted onto its own line. */}
              <span className="text-[13px] text-ink-3">
                {t('bill.splitHint')}
              </span>
            </div>

            {draft.overSize && (
              <OversellNotice
                policy={org.oversellPolicy}
                label={draft.overSize.label}
                colorLabel={draft.colorLabel}
                stock={draft.overSize.stock}
                entered={draft.overSize.qty ?? 0}
                onClamp={draft.clampOver}
                onDrop={draft.dropOver}
              />
            )}
          </>
        )}

        {lines.length > 0 && (
          <div className="border-t border-hairline">
            {lines.map((l, i) => (
              <div
                key={i}
                className="flex items-start justify-between gap-3 border-b border-hairline bg-surface px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-[15px] text-ink">
                    {l.item.name}, {l.colorLabel.toLowerCase()}
                  </div>
                  <div className="tabular text-[13px] text-ink-2">
                    {l.sizes.map((s) => `${s.label}:${s.qty}`).join('  ')} @ {money(l.rate)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="tabular text-[15px] font-medium text-ink">
                    {money(l.totalQty * l.rate)}
                  </span>
                  <button
                    onClick={() => setLines((prev) => prev.filter((_, j) => j !== i))}
                    className="text-[18px] text-ink-3"
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Total bar takes the flow colour on a purchase: the one structural tell. */}
      <div
        className="no-print flex items-center justify-between px-4 py-2.5"
        style={{ background: isSale ? 'var(--bg-sunken)' : flowWash }}
      >
        <span className="text-[13px] text-ink-2">
          {lines.length} line{lines.length === 1 ? '' : 's'}
          {draft.totalQty > 0 ? ' + this' : ''} · sub {money(totals.subTotal)}
        </span>
        <span
          className="cond tabular text-[19px] font-bold"
          style={{ color: isSale ? 'var(--text-1)' : flow }}
        >
          {money(totals.grandTotal)}
        </span>
      </div>

      {draft.item && entryMode === 'pad' && (
        <SizeRunPad
          draft={draft}
          onAdd={addLine}
          addLabel={addLabel}
          fillAllLabel={t('bill.sameForAll')}
        />
      )}
      {draft.item && entryMode === 'grid' && (
        <SizeGrid
          draft={draft}
          onAdd={addLine}
          addLabel={addLabel}
          fillAllLabel={t('bill.sameForAll')}
        />
      )}
      {draft.item && entryMode === 'shorthand' && (
        <ShorthandEntry
          draft={draft}
          onAdd={addLine}
          addLabel={addLabel}
          currencySymbol={org.currencySymbol}
        />
      )}

      {lines.length > 0 && (
        <div className="no-print border-t border-hairline bg-app p-3">
          <Button
            className="w-full"
            variant={isSale ? 'primary' : 'flow-out'}
            onClick={() => setStep('review')}
            disabled={!party}
          >
            {party ? t('bill.reviewSave') : t('bill.pickPartyFirst')}
          </Button>
        </div>
      )}

      <PartyPicker
        open={partyOpen}
        onClose={() => setPartyOpen(false)}
        parties={parties}
        type={isSale ? 'customer' : 'supplier'}
        balanceOf={balanceOf}
        currencySymbol={org.currencySymbol}
        onPick={setParty}
      />

      <Sheet open={modeOpen} onClose={() => setModeOpen(false)} title={t('bill.howToType')}>
        <div className="space-y-4 p-4">
          <Segmented<LineEntryMode>
            value={entryMode}
            onChange={(v) => setPrefs({ lineEntryMode: v })}
            options={[
              { value: 'pad', label: t('bill.sizePad') },
              { value: 'grid', label: t('bill.grid') },
              { value: 'shorthand', label: t('bill.typing') },
            ]}
          />
          <p className="text-[13px] text-ink-2">
            <strong className="text-ink">Size pad</strong> puts the sizes inside the keypad —
            a digit fills the size and moves to the next, so a four-size run is four taps.{' '}
            <strong className="text-ink">Grid</strong> is a cell per size, clearest to read and
            correct. <strong className="text-ink">Typing</strong> takes the whole run as one
            string like <code className="font-mono">s2 m2 l2 xl2</code>.
          </p>
          <p className="text-[13px] text-ink-3">
            This is a per-device choice. The shop default lives in Settings.
          </p>
        </div>
      </Sheet>

      {!costsReadable && isSale && profile?.role === 'manager' && (
        <div className="no-print px-4 py-1 text-[11px] text-ink-3">
          {t('bill.marginByOwner')}
        </div>
      )}
    </div>
  )
}

function OversellNotice({
  policy,
  label,
  colorLabel,
  stock,
  entered,
  onClamp,
  onDrop,
}: {
  policy: string
  label: string
  colorLabel: string
  stock: number
  entered: number
  onClamp: () => void
  onDrop: () => void
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]"
      style={{ background: 'var(--bad-wash)', color: 'var(--bad)' }}
    >
      <span className="flex-1">
        {label} {colorLabel.toLowerCase()}: only {stock} left, you entered {entered}.
      </span>
      <button onClick={onClamp} className="rounded-md bg-surface px-2.5 py-1.5 text-ink">
        Set to {stock}
      </button>
      <button onClick={onDrop} className="rounded-md bg-surface px-2.5 py-1.5 text-ink">
        Drop {label}
      </button>
      {policy === 'warn' && (
        <span className="w-full text-[12px] opacity-80">
          You can still bill it — the stock will go negative and show in the recount.
        </span>
      )}
    </div>
  )
}

/** Review, part-payment, and the save that writes everything in one batch. */
function ReviewStep(props: {
  direction: Direction
  lines: DraftLine[]
  totals: ReturnType<typeof computeTotals>
  taxMode: ReturnType<typeof resolveTaxMode>
  party: Party | null
  supplierBillNo: string
  onBack: () => void
  onDone: () => void
}) {
  const { direction, lines, totals, party } = props
  const isSale = direction === 'sale'
  const t = useT()
  const org = useApp((s) => s.org)
  const profile = useApp((s) => s.profile)
  const accounts = useApp((s) => s.accounts)
  const costsReadable = useApp((s) => s.costsReadable)
  const costOf = useCostOf()

  const [paid, setPaid] = useState<Paise>(0)
  const [mode, setMode] = useState<PaymentMode>('cash')
  const [accountId, setAccountId] = useState(
    accounts.find((a) => a.isDefault)?.id ?? accounts[0]?.id ?? '',
  )
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const [error, setError] = useState('')

  const money = (p: Paise) => formatMoney(p, org.currencySymbol)
  const pending = totals.grandTotal - paid

  function save() {
    if (!party || !profile) return
    setSaving(true)
    setError('')
    try {
      if (isSale) {
        const { invoice } = createSaleInvoice({
          user: profile,
          party: {
            id: party.id,
            name: party.name,
            gstin: party.gstin,
            stateCode: party.stateCode,
          },
          lines: lines.map((l) => ({
            item: l.item,
            colorSlug: l.colorSlug,
            colorLabel: l.colorLabel,
            sizes: l.sizes,
            rate: l.rate,
          })),
          amountPaid: paid,
          paymentMode: mode,
          accountId,
          costOf,
          costsReadable,
          taxContext: {
            gstEnabled: org.gstEnabled,
            orgStateCode: org.stateCode,
            roundOff: org.roundOff,
          },
        })
        // Never awaited: offline this promise stays unresolved by design, and
        // the local cache already reflects the write.
        setSaved(invoice.invoiceNo)
      } else {
        const { bill } = createPurchaseBill({
          user: profile,
          party: {
            id: party.id,
            name: party.name,
            gstin: party.gstin,
            stateCode: party.stateCode,
          },
          lines: lines.map((l) => ({
            item: l.item,
            colorSlug: l.colorSlug,
            colorLabel: l.colorLabel,
            sizes: l.sizes,
            rate: l.rate,
          })),
          supplierBillNo: props.supplierBillNo,
          amountPaid: paid,
          paymentMode: mode,
          accountId,
          taxContext: {
            gstEnabled: org.gstEnabled,
            orgStateCode: org.stateCode,
            roundOff: org.roundOff,
          },
        })
        setSaved(bill.billNo)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (saved) {
    return (
      <SavedConfirmation
        no={saved}
        isSale={isSale}
        partyName={party?.name ?? ''}
        total={money(totals.grandTotal)}
        paid={money(paid)}
        pending={money(pending)}
        onDone={props.onDone}
      />
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-hairline bg-surface px-4 py-3">
        <button onClick={props.onBack} className="text-[15px] text-ink-2">
          ←
        </button>
        <div className="cond flex-1 text-[17px] font-bold text-ink">
          {isSale ? 'Sale bill · review' : 'Purchase bill · review'}
        </div>
        <div className="text-[13px] text-ink-2">{party?.name}</div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {lines.map((l, i) => (
          <div
            key={i}
            className="flex items-start justify-between gap-3 border-b border-hairline bg-surface px-4 py-3"
          >
            <div className="min-w-0">
              <div className="text-[15px] text-ink">
                {l.item.name}, {l.colorLabel.toLowerCase()}
              </div>
              <div className="tabular text-[13px] text-ink-2">
                {l.sizes.map((s) => `${s.label}:${s.qty}`).join('  ')} @ {money(l.rate)}
              </div>
            </div>
            <span className="tabular shrink-0 text-[15px] font-medium text-ink">
              {money(l.totalQty * l.rate)}
            </span>
          </div>
        ))}

        <div className="space-y-1.5 bg-surface px-4 py-3 text-[14px]">
          <TotalRow label={t('bill.taxable')} value={money(totals.subTotal)} />
          {totals.cgst > 0 && (
            <>
              <TotalRow label="CGST" value={money(totals.cgst)} />
              <TotalRow label="SGST" value={money(totals.sgst)} />
            </>
          )}
          {totals.igst > 0 && <TotalRow label="IGST" value={money(totals.igst)} />}
          {totals.roundOff !== 0 && (
            <TotalRow label={t('bill.roundOff')} value={money(totals.roundOff)} />
          )}
          <div className="flex justify-between border-t border-hairline pt-2">
            <span className="cond text-[16px] font-bold text-ink">
              {isSale ? t('bill.billTotal') : `${t('dash.payable')} · ${party?.name ?? ''}`}
            </span>
            <span className="cond tabular text-[19px] font-bold text-ink">
              {money(totals.grandTotal)}
            </span>
          </div>
        </div>

        <div className="mt-2 bg-surface px-4 py-3">
          <div className="mb-2 text-[12px] tracking-wide text-ink-3 uppercase">
            {t('bill.paymentNow')}
          </div>
          <div className="flex gap-2">
            <input
              inputMode="decimal"
              value={paid ? paid / 100 : ''}
              onChange={(e) => setPaid(toPaise(e.target.value))}
              placeholder="0"
              className="tabular flex-1 rounded-lg border border-hairline bg-app px-3 py-2.5 text-[17px] text-ink outline-none focus:border-accent"
            />
            <button
              onClick={() => setPaid(totals.grandTotal)}
              className="rounded-lg bg-sunken px-4 text-[14px] text-ink-2"
            >
              {t('action.full')}
            </button>
          </div>

          <div className="mt-2 flex gap-1.5">
            {(['cash', 'upi', 'bank'] as PaymentMode[]).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className="flex-1 rounded-lg border px-2 py-2 text-[13px] capitalize"
                style={{
                  background: mode === m ? 'var(--accent-wash)' : 'var(--bg-surface)',
                  borderColor: mode === m ? 'var(--accent)' : 'var(--border)',
                  color: 'var(--text-1)',
                }}
              >
                {m}
              </button>
            ))}
          </div>

          {paid > 0 && accounts.length > 0 && (
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="mt-2 w-full rounded-lg border border-hairline bg-app px-3 py-2.5 text-[14px] text-ink"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}

          <div className="mt-2 flex justify-between text-[14px]">
            <span className="text-ink-2">{t('bill.staysPending')}</span>
            <span className="tabular font-medium text-ink">{money(pending)}</span>
          </div>
        </div>

        {error && <div className="px-4 py-3 text-[13px] text-bad">{error}</div>}
      </div>

      <div className="no-print border-t border-hairline bg-app p-3">
        <Button
          className="w-full"
          variant={isSale ? 'primary' : 'flow-out'}
          onClick={save}
          disabled={saving || (paid > 0 && !accountId)}
        >
          {paid > 0 && !accountId ? t('acct.noAccounts') : saving ? '…' : t('action.save')}
        </Button>
      </div>
    </div>
  )
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-ink-2">{label}</span>
      <span className="tabular text-ink">{value}</span>
    </div>
  )
}

/**
 * The confirmation is where the offline promise is kept. It states plainly that
 * the bill is already counted -- in stock and in the party's pending -- because
 * a queued write that looks unsaved is the fastest way to lose a user's trust.
 */
function SavedConfirmation(props: {
  no: string
  isSale: boolean
  partyName: string
  total: string
  paid: string
  pending: string
  onDone: () => void
}) {
  const t = useT()
  const sync = useApp((s) => s.sync)
  const offline = sync !== 'synced'

  return (
    <div className="flex h-full flex-col justify-center gap-4 p-6">
      <div
        className="rounded-xl p-5"
        style={{ background: 'var(--flow-in-wash)', color: 'var(--flow-in)' }}
      >
        <div className="text-[15px] font-medium">
          ✓ #{props.no} {t('bill.saved')}
        </div>
        <p className="mt-1 text-[13px] opacity-90">
          Saved on this phone. It is counted in your stock
          {props.isSale ? ` and in ${props.partyName}'s pending` : ''} right now.
        </p>
      </div>

      {offline && (
        <div
          className="rounded-xl p-4 text-[13px]"
          style={{ background: 'var(--offline-wash)', color: 'var(--offline)' }}
        >
          <strong>↻ Waiting to sync.</strong> Uploads by itself when the network returns.
          Nothing to do.
        </div>
      )}

      <div className="card space-y-2 p-4 text-[14px]">
        <div className="flex justify-between">
          <span className="text-ink-2">{t('bill.billTotal')}</span>
          <span className="tabular font-medium text-ink">{props.total}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-ink-2">{t('bill.paid')}</span>
          <span className="tabular text-ink">{props.paid}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-ink-2">{t('bill.pending')}</span>
          <span className="tabular font-medium text-ink">{props.pending}</span>
        </div>
      </div>

      <Button onClick={props.onDone}>{t('action.done')}</Button>
    </div>
  )
}

/**
 * Step one of a bill. Owns the whole screen so it cannot be missed, and offers
 * the handful of parties actually billed recently before making anyone search.
 */
function PickPartyFirst({
  title,
  subtitle,
  searchLabel,
  recentLabel,
  addLabel,
  isSale,
  flow,
  recent,
  onOpen,
  onPick,
  currencySymbol,
  balanceOf,
  onAdd,
}: {
  title: string
  subtitle: string
  searchLabel: string
  recentLabel: string
  addLabel: string
  isSale: boolean
  flow: string
  recent: Party[]
  onOpen: () => void
  onPick: (p: Party) => void
  currencySymbol: string
  balanceOf: (id: string) => number
  onAdd: () => void
}) {
  return (
    <div className="p-4">
      <h2 className="cond text-[20px] font-bold text-ink">{title}</h2>
      <p className="mt-0.5 mb-3 text-[13px] text-ink-2">{subtitle}</p>

      <Button className="w-full" onClick={onOpen} variant={isSale ? 'primary' : 'flow-out'}>
        {searchLabel}
      </Button>

      {recent.length > 0 && (
        <>
          <div className="mt-5 mb-2 text-[12px] tracking-wide text-ink-3 uppercase">
            {recentLabel}
          </div>
          <div className="space-y-1.5">
            {recent.map((p) => {
              const bal = Math.abs(balanceOf(p.id))
              return (
                <button
                  key={p.id}
                  onClick={() => onPick(p)}
                  className="card flex w-full items-center justify-between px-3.5 py-3 text-left active:scale-[0.99]"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium text-ink">
                      {p.name}
                    </span>
                    <span className="block truncate text-[13px] text-ink-2">
                      {p.phone}
                      {p.billingAddress ? ` · ${p.billingAddress}` : ''}
                    </span>
                  </span>
                  {bal > 0 && (
                    <span className="tabular shrink-0 text-[14px]" style={{ color: flow }}>
                      {formatMoney(bal, currencySymbol)}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </>
      )}

      <button onClick={onAdd} className="mt-4 w-full py-2 text-[14px] text-accent">
        {addLabel}
      </button>
    </div>
  )
}
