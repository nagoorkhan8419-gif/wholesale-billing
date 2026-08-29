/**
 * file → map → check → confirm. Nothing is written until the last tap.
 *
 * The row-check step is the one that matters: real sheets are messy, and an
 * import that silently drops rows is worse than one that refuses. Every problem
 * is grouped, counted, and downloadable as an error sheet.
 */
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Empty, Segmented, Select } from '../../components/ui'
import { formatMoney } from '../../lib/money'
import { autoMap, matchedCount, parseFile, type ParsedFile } from '../../lib/import/parse'
import {
  groupIssues,
  issuesToCsv,
  normalizeName,
  validateParties,
  validateProducts,
} from '../../lib/import/validate'
import { commitParties, commitProducts, planProducts } from '../../lib/import/commit'
import {
  PARTY_FIELDS,
  PRODUCT_FIELDS,
  type FieldKey,
  type ParsedPartyRow,
  type ParsedProductRow,
} from '../../lib/import/types'
import { useApp } from '../../store'

type Kind = 'products' | 'parties'
type Step = 1 | 2 | 3 | 4

export default function ImportScreen() {
  const navigate = useNavigate()
  const org = useApp((s) => s.org)
  const items = useApp((s) => s.items)
  const parties = useApp((s) => s.parties)
  const balances = useApp((s) => s.balances)
  const profile = useApp((s) => s.profile)
  const fileInput = useRef<HTMLInputElement>(null)

  const [kind, setKind] = useState<Kind>('products')
  const [step, setStep] = useState<Step>(1)
  const [file, setFile] = useState<File | null>(null)
  const [parsed, setParsed] = useState<ParsedFile | null>(null)
  const [mapping, setMapping] = useState<Record<string, FieldKey>>({})
  const [defaultPartyType, setDefaultPartyType] = useState<'customer' | 'supplier'>('customer')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState<string | null>(null)

  const fields = kind === 'products' ? PRODUCT_FIELDS : PARTY_FIELDS
  const money = (p: number) => formatMoney(p, org.currencySymbol)

  const knownSizes = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const item of items) map.set(normalizeName(item.name), item.sizes)
    return map
  }, [items])

  const validation = useMemo(() => {
    if (!parsed) return null
    return kind === 'products'
      ? validateProducts(parsed.rows, mapping, { sizesByProduct: knownSizes })
      : validateParties(parsed.rows, mapping, defaultPartyType)
  }, [parsed, mapping, kind, knownSizes, defaultPartyType])

  const groups = useMemo(() => (validation ? groupIssues(validation.issues) : []), [validation])
  const warnCount = groups.filter((g) => g.level === 'warn').reduce((s, g) => s + g.count, 0)

  const plans = useMemo(() => {
    if (!validation || kind !== 'products') return []
    return planProducts(validation.rows as ParsedProductRow[], items)
  }, [validation, kind, items])

  async function onFile(f: File) {
    setError('')
    setFile(f)
    try {
      const p = await parseFile(f)
      if (p.headers.length === 0) {
        setError('That file has no header row. The first row should name the columns.')
        return
      }
      setParsed(p)
      setMapping(autoMap(p.headers, fields))
      setStep(2)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function commit() {
    if (!validation || !profile) return
    setBusy(true)
    setError('')
    try {
      if (kind === 'products') {
        const r = await commitProducts(
          profile.uid,
          plans,
          { pricesIncludeTax: org.pricesIncludeTax },
          (p) => setProgress(`${p.done} of ${p.total}`),
        )
        setResult(
          `${r.created} products added, ${r.updated} updated${r.skipped ? `, ${r.skipped} opening-stock rows already imported and skipped` : ''}.`,
        )
      } else {
        const r = await commitParties(
          profile.uid,
          validation.rows as ParsedPartyRow[],
          parties,
          balances,
          (p) => setProgress(`${p.done} of ${p.total}`),
        )
        setResult(
          `${r.created} parties added, ${r.updated} updated${r.skipped ? `, ${r.skipped} opening balances already imported and skipped` : ''}.`,
        )
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  function downloadErrors() {
    if (!validation) return
    const blob = new Blob([issuesToCsv(validation.issues)], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'import-problems.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  /**
   * The template is deliberately a WORKED example, not empty headers: one
   * product shown across every colour and size so the row-per-combination
   * shape is obvious, a second product on a different size list, and a
   * single-size product. Copying a pattern beats reading instructions.
   */
  function downloadTemplate() {
    const rows =
      kind === 'products'
        ? [
            'product,sku,colour,size,qty,cost,rate,hsn,gst',
            '# One row per colour+size. Repeat the product name on every row.',
            'Cotton Shirt,CS01,Black,S,12,310,450,6205,5',
            'Cotton Shirt,CS01,Black,M,24,310,450,6205,5',
            'Cotton Shirt,CS01,Black,L,24,310,450,6205,5',
            'Cotton Shirt,CS01,Black,XL,12,310,450,6205,5',
            'Cotton Shirt,CS01,Black,XXL,6,310,495,6205,5',
            'Cotton Shirt,CS01,Navy Blue,S,10,310,450,6205,5',
            'Cotton Shirt,CS01,Navy Blue,M,20,310,450,6205,5',
            'Cotton Shirt,CS01,Navy Blue,L,20,310,450,6205,5',
            'Cotton Shirt,CS01,Navy Blue,XL,8,310,450,6205,5',
            'Cotton Shirt,CS01,Navy Blue,XXL,4,310,495,6205,5',
            'Cotton Shirt,CS01,Cream,M,15,310,450,6205,5',
            'Cotton Shirt,CS01,Cream,L,15,310,450,6205,5',
            '# A different size list on the same sheet is fine.',
            'Denim Jeans - Slim,DJ02,Blue,32,10,620,890,6203,12',
            'Denim Jeans - Slim,DJ02,Blue,34,14,620,890,6203,12',
            'Denim Jeans - Slim,DJ02,Blue,36,10,620,890,6203,12',
            'Denim Jeans - Slim,DJ02,Black,32,8,620,890,6203,12',
            'Denim Jeans - Slim,DJ02,Black,34,12,620,890,6203,12',
            '# Leave rate blank to inherit the product default.',
            'Kurta - Chikan,KC03,Cream,M,20,480,720,6211,5',
            'Kurta - Chikan,KC03,Cream,L,20,480,,6211,5',
            '# Single-size goods still need a size column -- use Free.',
            'Cotton Dupatta,CD04,Maroon,Free,40,150,240,6214,5',
          ]
        : [
            'name,phone,address,type,gstin,balance',
            '# balance = what they owe you (customer) or you owe them (supplier).',
            'Ramesh Textiles,9824033111,Ring Road Surat,customer,24AAFCR5678K1Z9,202300',
            'Jain Garments,9879061002,Salabatpura Surat,customer,,118600',
            'Kiran Collection,9601077345,Udhna Surat,customer,,0',
            'Shree Fabrics,9824099001,Surat,supplier,24AABCS1234M1Z5,64000',
            'Ludhiana Knitwear Co,9815022110,Ludhiana,supplier,,131200',
          ]

    const blob = new Blob([rows.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${kind}-template.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (result) {
    return (
      <div className="p-6">
        <div
          className="rounded-xl p-5"
          style={{ background: 'var(--flow-in-wash)', color: 'var(--flow-in)' }}
        >
          <div className="text-[15px] font-medium">✓ Import finished</div>
          <p className="mt-1 text-[13px] opacity-90">{result}</p>
        </div>
        <p className="mt-3 text-[13px] text-ink-2">
          Running the same sheet again is safe — it will update what is already here rather
          than adding it twice.
        </p>
        <div className="mt-4 flex gap-2">
          <Button className="flex-1" onClick={() => navigate(kind === 'products' ? '/stock' : '/parties')}>
            See what came in
          </Button>
          <Button
            className="flex-1"
            variant="ghost"
            onClick={() => {
              setResult(null)
              setStep(1)
              setParsed(null)
              setFile(null)
            }}
          >
            Import another
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="pb-8">
      <div className="flex items-center gap-3 border-b border-hairline bg-surface px-4 py-3">
        <button onClick={() => (step === 1 ? navigate(-1) : setStep((step - 1) as Step))} className="text-[15px] text-ink-2">
          ←
        </button>
        <div className="cond flex-1 text-[17px] font-bold text-ink">Import from sheet</div>
        <div className="text-[13px] text-ink-3">{step} / 4</div>
      </div>

      {step === 1 && (
        <div className="space-y-4 p-4">
          <p className="text-[14px] text-ink-2">
            Bring in years of history at once. One sheet at a time.
          </p>
          <Segmented<Kind>
            value={kind}
            onChange={(v) => {
              setKind(v)
              setParsed(null)
              setFile(null)
            }}
            options={[
              { value: 'products', label: 'Products & stock' },
              { value: 'parties', label: 'Customers & suppliers' },
            ]}
          />

          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onFile(f)
            }}
          />

          <button
            onClick={() => fileInput.current?.click()}
            className="w-full rounded-xl border border-dashed border-hairline py-10 text-center"
          >
            <div className="text-[15px] font-medium text-ink">Choose a file</div>
            <div className="text-[13px] text-ink-3">.csv</div>
          </button>

          {file && <p className="text-[13px] text-ink-2">{file.name}</p>}
          {error && <p className="text-[13px] text-bad">{error}</p>}

          <p className="text-[13px] text-ink-3">
            Only CSV. In Excel or Google Sheets choose File → Save as / Download → CSV.{' '}
            <button onClick={downloadTemplate} className="text-accent underline">
              Download the template
            </button>{' '}
            and paste your data into it if it is easier.
          </p>
        </div>
      )}

      {step === 2 && parsed && (
        <div className="space-y-3 p-4">
          <div
            className="rounded-lg px-3 py-2 text-[13px]"
            style={{ background: 'var(--accent-wash)', color: 'var(--accent)' }}
          >
            ✓ {matchedCount(mapping)} of {parsed.headers.length} columns matched automatically
          </div>

          {kind === 'parties' && (
            <Segmented
              value={defaultPartyType}
              onChange={(v) => setDefaultPartyType(v as 'customer' | 'supplier')}
              options={[
                { value: 'customer', label: 'These are customers' },
                { value: 'supplier', label: 'These are suppliers' },
              ]}
            />
          )}

          {parsed.headers.map((header) => (
            <div key={header} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-ink uppercase">{header}</div>
                <div className="truncate text-[12px] text-ink-3">
                  "{parsed.rows[0]?.cells[header] ?? ''}"
                </div>
              </div>
              <Select
                value={mapping[header] ?? 'skip'}
                onChange={(e) =>
                  setMapping({ ...mapping, [header]: e.target.value as FieldKey })
                }
                className="w-40"
              >
                {fields.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </Select>
            </div>
          ))}

          <Button className="w-full" onClick={() => setStep(3)}>
            Check {parsed.rows.length.toLocaleString('en-IN')} rows
          </Button>
        </div>
      )}

      {step === 3 && validation && (
        <div className="p-4">
          <div className="mb-3 grid grid-cols-3 gap-2 text-center">
            <Stat value={validation.rows.length} label="ready" color="var(--ok)" />
            <Stat value={warnCount} label="needs a look" color="var(--warn)" />
            <Stat value={validation.skipped.length} label="will be skipped" color="var(--bad)" />
          </div>

          {groups.length === 0 ? (
            <Empty title="Every row is clean" hint="Nothing needs a decision." />
          ) : (
            <div className="space-y-2">
              {groups.map((g) => (
                <div key={g.kind} className="card p-3">
                  <div className="flex items-baseline justify-between">
                    <span
                      className="text-[14px] font-medium"
                      style={{ color: g.level === 'error' ? 'var(--bad)' : 'var(--warn)' }}
                    >
                      {g.kind} · {g.count} row{g.count === 1 ? '' : 's'}
                    </span>
                    <span className="text-[12px] text-ink-3">
                      row {g.rowNumbers.slice(0, 3).join(' · ')}
                      {g.rowNumbers.length > 3 ? ` · +${g.rowNumbers.length - 3}` : ''}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[13px] text-ink-2">{g.sample.message}</p>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 flex gap-2">
            <Button className="flex-1" onClick={() => setStep(4)} disabled={validation.rows.length === 0}>
              Preview {validation.rows.length.toLocaleString('en-IN')} rows
            </Button>
            {validation.issues.length > 0 && (
              <Button variant="ghost" onClick={downloadErrors}>
                Error sheet
              </Button>
            )}
          </div>
          <p className="mt-2 text-[12px] text-ink-3">
            {validation.skipped.length} skipped rows stay in your file. Nothing is imported yet.
          </p>
        </div>
      )}

      {step === 4 && validation && (
        <div className="p-4">
          <div className="card mb-3 p-4">
            <div className="mb-2 text-[11px] tracking-wide text-ink-3 uppercase">After import</div>
            {kind === 'products' ? (
              <>
                <PreviewRow label="Products added or updated" value={String(plans.length)} />
                <PreviewRow
                  label="Stock rows"
                  value={String(validation.rows.length)}
                />
                <PreviewRow
                  label="Opening pieces"
                  value={(validation.rows as ParsedProductRow[])
                    .reduce((s, r) => s + r.qty, 0)
                    .toLocaleString('en-IN')}
                />
                <PreviewRow
                  label="Opening stock value"
                  value={money(
                    (validation.rows as ParsedProductRow[]).reduce(
                      (s, r) => s + r.qty * (r.cost || 0),
                      0,
                    ),
                  )}
                />
              </>
            ) : (
              <>
                <PreviewRow label="Parties" value={String(validation.rows.length)} />
                <PreviewRow
                  label="Total opening balance"
                  value={money(
                    (validation.rows as ParsedPartyRow[]).reduce(
                      (s, r) => s + r.openingBalance,
                      0,
                    ),
                  )}
                />
              </>
            )}
          </div>

          <div className="mb-2 text-[11px] tracking-wide text-ink-3 uppercase">first rows</div>
          <div className="card divide-y divide-hairline">
            {validation.rows.slice(0, 5).map((r) => (
              <div key={r.rowNumber} className="flex justify-between px-3 py-2 text-[13px]">
                {kind === 'products' ? (
                  <>
                    <span className="truncate text-ink">
                      {(r as ParsedProductRow).product} · {(r as ParsedProductRow).color} ·{' '}
                      {(r as ParsedProductRow).size}
                    </span>
                    <span className="tabular text-ink-2">
                      {(r as ParsedProductRow).qty} · {money((r as ParsedProductRow).rate)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="truncate text-ink">{(r as ParsedPartyRow).name}</span>
                    <span className="tabular text-ink-2">
                      {money((r as ParsedPartyRow).openingBalance)}
                    </span>
                  </>
                )}
              </div>
            ))}
          </div>

          {error && <p className="mt-3 text-[13px] text-bad">{error}</p>}

          <Button className="mt-4 w-full" onClick={commit} disabled={busy}>
            {busy
              ? `Importing… ${progress}`
              : `Import ${validation.rows.length.toLocaleString('en-IN')} rows`}
          </Button>
          <p className="mt-2 text-[12px] text-ink-3">
            Safe to run again later — rows match on{' '}
            {kind === 'products' ? 'SKU or product name' : 'phone number or name'}, so a repeat
            updates instead of duplicating.
          </p>
        </div>
      )}
    </div>
  )
}

function Stat({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <div className="card py-3">
      <div className="cond tabular text-[22px] font-bold" style={{ color }}>
        {value.toLocaleString('en-IN')}
      </div>
      <div className="text-[12px] text-ink-2">{label}</div>
    </div>
  )
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between py-1 text-[14px]">
      <span className="text-ink-2">{label}</span>
      <span className="tabular font-medium text-ink">{value}</span>
    </div>
  )
}
