/**
 * A product is a colour list, a size list, one default rate, and a short list of
 * exceptions. Combinations are generated, never typed -- which is why 48 rows
 * never appear on this screen.
 *
 * Colour and size sets autofill from what has already been entered, ranked by
 * how often they are used, so the second product of a type is nearly no typing.
 */
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Input, SectionLabel, Select, Toggle } from '../../components/ui'
import { formatMoney, toPaise } from '../../lib/money'
import { slugSegment } from '../../lib/variants'
import { createItem, updateItem } from '../../data/items'
import { saveItemCost } from '../../data/costs'
import { can } from '../../data/users'
import { useApp, useT } from '../../store'
import type { Paise } from '../../data/schema'

export default function ProductEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const t = useT()
  const org = useApp((s) => s.org)
  const items = useApp((s) => s.items)
  const costs = useApp((s) => s.costs)
  const profile = useApp((s) => s.profile)
  const existing = items.find((i) => i.id === id)
  const showCost = can.viewCostAndMargin(profile) || org.managerCanReadCosts

  const [name, setName] = useState(existing?.name ?? '')
  const [sku, setSku] = useState(existing?.sku ?? '')
  const [hsn, setHsn] = useState(existing?.hsnSac ?? '')
  const [gstPct, setGstPct] = useState(
    existing?.gstRatePct ?? (org.gstEnabled ? org.defaultGstRatePct : 0),
  )
  const [rate, setRate] = useState<Paise>(existing?.salePrice ?? 0)
  const [cost, setCost] = useState<Paise>(
    costs.find((c) => c.itemId === id)?.purchasePrice ?? 0,
  )
  const [colors, setColors] = useState<string[]>(existing?.colors ?? [])
  const [sizes, setSizes] = useState<string[]>(existing?.sizes ?? [])
  const [reorder, setReorder] = useState(existing?.reorderLevel ?? 0)
  const [inclusive, setInclusive] = useState(
    existing?.priceInclusive ?? org.pricesIncludeTax,
  )
  const [overrides, setOverrides] = useState<Record<string, Paise>>(
    existing?.priceOverrides ?? {},
  )
  const [newColor, setNewColor] = useState('')
  const [busy, setBusy] = useState(false)

  /**
   * Suggestions ranked by how often each colour/size set already appears in the
   * catalog -- the user asked for autofill from previously added items.
   */
  const { colorSuggestions, sizeSuggestions } = useMemo(() => {
    const colorFreq = new Map<string, number>()
    const sizeSetFreq = new Map<string, number>()
    for (const item of items) {
      for (const c of item.colors) colorFreq.set(c, (colorFreq.get(c) ?? 0) + 1)
      const key = item.sizes.join('|')
      if (key) sizeSetFreq.set(key, (sizeSetFreq.get(key) ?? 0) + 1)
    }
    const presetSets = Object.entries(org.sizePresets ?? {}).map(([label, list]) => ({
      label,
      list,
      uses: sizeSetFreq.get(list.join('|')) ?? 0,
    }))
    const usedSets = [...sizeSetFreq.entries()]
      .filter(([key]) => !presetSets.some((p) => p.list.join('|') === key))
      .map(([key, uses]) => ({ label: 'Used before', list: key.split('|'), uses }))

    return {
      colorSuggestions: [
        ...[...colorFreq.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c),
        ...(org.colorPresets ?? []),
      ]
        .filter((c, i, arr) => arr.indexOf(c) === i)
        .filter((c) => !colors.includes(c))
        .slice(0, 12),
      sizeSuggestions: [...presetSets, ...usedSets].sort((a, b) => b.uses - a.uses),
    }
  }, [items, org.sizePresets, org.colorPresets, colors])

  const combinations = colors.length * sizes.length

  async function save() {
    if (!profile || !name.trim() || colors.length === 0 || sizes.length === 0) return
    setBusy(true)
    try {
      const fields = {
        name: name.trim(),
        sku: sku.trim() || slugSegment(name).toUpperCase().slice(0, 12),
        unit: 'pcs',
        barcode: '',
        hsnSac: hsn.trim(),
        gstRatePct: Number(gstPct) || 0,
        priceInclusive: inclusive,
        colors,
        sizes,
        sizePresetName: '',
        salePrice: rate,
        priceOverrides: overrides,
        reorderLevel: Number(reorder) || 0,
      }
      const itemId = existing
        ? (await updateItem(profile.uid, existing.id, fields), existing.id)
        : createItem(profile.uid, fields).id
      if (showCost && cost > 0) await saveItemCost(profile.uid, itemId, cost)
      navigate('/stock')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pb-6">
      <div className="flex items-center gap-3 border-b border-hairline bg-surface px-4 py-3">
        <button onClick={() => navigate(-1)} className="text-[15px] text-ink-2">
          ←
        </button>
        <div className="cond flex-1 text-[17px] font-bold text-ink">
          {existing ? existing.name : t('stock.newProduct')}
        </div>
      </div>

      <div className="space-y-3 p-4">
        <Input label={t('stock.productName')} value={name} onChange={(e) => setName(e.target.value)} placeholder="Cotton Shirt" />
        <div className="grid grid-cols-2 gap-3">
          <Input label={t('prod.sku')} value={sku} onChange={(e) => setSku(e.target.value)} placeholder="auto" />
          <Input label={t('stock.reorderLevel')} inputMode="numeric" value={reorder || ''} onChange={(e) => setReorder(Number(e.target.value.replace(/\D/g, '')) || 0)} hint={t('prod.perCombination')} />
        </div>
        {org.gstEnabled && (
          <div className="grid grid-cols-2 gap-3">
            <Input label={t('prod.hsn')} value={hsn} onChange={(e) => setHsn(e.target.value)} placeholder="6205" />
            <Input label={t('prod.gstPct')} inputMode="decimal" value={gstPct} onChange={(e) => setGstPct(Number(e.target.value) || 0)} />
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {showCost && (
            <Input label={t('stock.defaultCost')} inputMode="decimal" value={cost ? cost / 100 : ''} onChange={(e) => setCost(toPaise(e.target.value))} />
          )}
          <Input label={t('stock.defaultRate')} inputMode="decimal" value={rate ? rate / 100 : ''} onChange={(e) => setRate(toPaise(e.target.value))} />
        </div>
        {org.gstEnabled && (
          <Toggle checked={inclusive} onChange={setInclusive} label={t('prod.rateIncludesGst')} hint={t('prod.rateIncludesHint')} />
        )}
      </div>

      <SectionLabel>
        {t('stock.colours')} · {colors.length}
      </SectionLabel>
      <div className="px-4">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {colors.map((c) => (
            <span key={c} className="flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-[14px] text-ink">
              {c}
              <button onClick={() => setColors(colors.filter((x) => x !== c))} className="text-ink-3">×</button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            value={newColor}
            onChange={(e) => setNewColor(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newColor.trim()) {
                setColors([...colors, newColor.trim()])
                setNewColor('')
              }
            }}
            placeholder={t('prod.addColour')}
            className="flex-1 rounded-lg border border-hairline bg-surface px-3 py-2.5 text-ink outline-none focus:border-accent"
          />
          <Button
            variant="ghost"
            onClick={() => {
              if (newColor.trim()) {
                setColors([...colors, newColor.trim()])
                setNewColor('')
              }
            }}
          >
            {t('action.add')}
          </Button>
        </div>
        {colorSuggestions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {colorSuggestions.map((c) => (
              <button
                key={c}
                onClick={() => setColors([...colors, c])}
                className="rounded-lg bg-sunken px-2.5 py-1.5 text-[13px] text-ink-2"
              >
                + {c}
              </button>
            ))}
          </div>
        )}
      </div>

      <SectionLabel>
        {t('stock.sizes')} · {sizes.length}
      </SectionLabel>
      <div className="px-4">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {sizes.map((s) => (
            <span key={s} className="flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-[14px] text-ink">
              {s}
              <button onClick={() => setSizes(sizes.filter((x) => x !== s))} className="text-ink-3">×</button>
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {sizeSuggestions.map((set) => (
            <button
              key={set.label + set.list.join()}
              onClick={() => setSizes(set.list)}
              className="rounded-lg bg-sunken px-2.5 py-1.5 text-left text-[13px] text-ink-2"
            >
              <span className="block text-ink">{set.label}</span>
              <span className="text-[12px]">{set.list.join(' · ')}</span>
            </button>
          ))}
        </div>
      </div>

      {combinations > 0 && (
        <>
          <SectionLabel>
            {combinations} {t('prod.combinations')}
          </SectionLabel>
          <div className="px-4">
            <p className="mb-3 text-[13px] text-ink-2">
              {t('prod.inheritHint')}
            </p>
            {Object.entries(overrides).map(([key, value]) => (
              <div key={key} className="mb-1.5 flex items-center gap-2 rounded-lg border border-hairline bg-surface px-3 py-2">
                <span className="flex-1 text-[14px] text-ink">{describeOverride(key)}</span>
                <span className="tabular text-[14px] text-ink">{formatMoney(value, org.currencySymbol)}</span>
                <button
                  onClick={() => {
                    const next = { ...overrides }
                    delete next[key]
                    setOverrides(next)
                  }}
                  className="text-ink-3"
                >
                  ×
                </button>
              </div>
            ))}
            <ExceptionAdder colors={colors} sizes={sizes} onAdd={(k, v) => setOverrides({ ...overrides, [k]: v })} />
          </div>
        </>
      )}

      <div className="px-4 pt-6">
        <Button
          className="w-full"
          onClick={save}
          disabled={busy || !name.trim() || colors.length === 0 || sizes.length === 0}
        >
          {busy ? '…' : t('stock.saveProduct')}
        </Button>
      </div>
    </div>
  )
}

function describeOverride(key: string): string {
  if (key.startsWith('__')) return `${key.slice(2)} · all colours`
  if (!key.includes('__')) return `${key} · all sizes`
  const [color, size] = key.split('__')
  return `${color} · ${size}`
}

function ExceptionAdder({
  colors,
  sizes,
  onAdd,
}: {
  colors: string[]
  sizes: string[]
  onAdd: (key: string, value: Paise) => void
}) {
  const t = useT()
  const [scope, setScope] = useState('')
  const [amount, setAmount] = useState<Paise>(0)

  return (
    <div className="mt-2 flex gap-2">
      <Select value={scope} onChange={(e) => setScope(e.target.value)} className="flex-1">
        <option value="">{t('prod.priceException')}</option>
        {sizes.map((s) => (
          <option key={`s-${s}`} value={`__${slugSegment(s)}`}>
            {s} · all colours
          </option>
        ))}
        {colors.map((c) => (
          <option key={`c-${c}`} value={slugSegment(c)}>
            {c} · all sizes
          </option>
        ))}
      </Select>
      <input
        inputMode="decimal"
        value={amount ? amount / 100 : ''}
        onChange={(e) => setAmount(toPaise(e.target.value))}
        placeholder="₹"
        className="tabular w-24 rounded-lg border border-hairline bg-surface px-3 py-2.5 text-ink outline-none focus:border-accent"
      />
      <Button
        variant="ghost"
        disabled={!scope || amount <= 0}
        onClick={() => {
          onAdd(scope, amount)
          setScope('')
          setAmount(0)
        }}
      >
        Add
      </Button>
    </div>
  )
}
