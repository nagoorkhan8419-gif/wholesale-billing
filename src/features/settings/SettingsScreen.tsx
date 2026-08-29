/**
 * Every choice the app could have made for you, made changeable.
 *
 * Brand colours here re-value the design tokens, so both themes update and the
 * printed invoice stays black on white. Nothing in the app hardcodes a colour.
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Input, SectionLabel, Segmented, Toggle } from '../../components/ui'
import { applyBrandTheme } from '../../lib/brand'
import { LANGUAGES, type Lang } from '../../lib/i18n'
import { saveOrgConfig } from '../../data/config'
import { recountFromLedger } from '../../data/items'
import { recountAccounts } from '../../data/accounts'
import { rebuildMonthlyRollups } from '../../data/rollups'
import { setPrefs, useApp, useCostOf, useLang } from '../../store'
import type {
  LineEntryMode,
  OversellPolicy,
  ThemeChoice,
} from '../../data/schema'

export default function SettingsScreen() {
  const navigate = useNavigate()
  const org = useApp((s) => s.org)
  const prefs = useApp((s) => s.prefs)
  const profile = useApp((s) => s.profile)
  const costOf = useCostOf()
  const lang = useLang()
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState('')

  const set = (patch: Parameters<typeof saveOrgConfig>[0]) => saveOrgConfig(patch)

  async function run(label: string, fn: () => Promise<string>) {
    setBusy(label)
    setResult('')
    try {
      setResult(await fn())
    } catch (e) {
      setResult((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="pb-10">
      <div className="flex items-center gap-3 border-b border-hairline bg-surface px-4 py-3">
        <button onClick={() => navigate(-1)} className="text-[15px] text-ink-2">←</button>
        <div className="cond flex-1 text-[17px] font-bold text-ink">Settings</div>
      </div>

      <SectionLabel>business</SectionLabel>
      <div className="space-y-3 px-4">
        <Input
          label="Business name"
          value={org.name}
          onChange={(e) => set({ name: e.target.value })}
          hint="Shown in the app, on bills, and when you share"
        />
        <Input label="Address" value={org.address} onChange={(e) => set({ address: e.target.value })} />
        <Input label="Phone" value={org.phone} onChange={(e) => set({ phone: e.target.value })} />
        <p className="text-[12px] text-ink-3">
          Renaming changes the app, the bill header and what you share. A phone that has
          already added this app to its home screen keeps the old icon label until it is
          removed and added again.
        </p>
      </div>

      <SectionLabel>billing</SectionLabel>
      <div className="px-4">
        <Toggle
          checked={org.gstEnabled}
          onChange={(v) => set({ gstEnabled: v })}
          label="GST invoices"
          hint="Off prints a plain bill with no HSN or tax columns. Bills already saved keep the tax they were created with — switching this never rewrites history."
        />
        {org.gstEnabled && (
          <div className="grid grid-cols-2 gap-3 py-2">
            <Input
              label="Your GSTIN"
              value={org.gstin}
              onChange={(e) => set({ gstin: e.target.value.toUpperCase() })}
              placeholder="24AACFK1234B1ZP"
            />
            <Input
              label="Default GST %"
              inputMode="decimal"
              value={org.defaultGstRatePct}
              onChange={(e) => set({ defaultGstRatePct: Number(e.target.value) || 0 })}
              hint="Starting rate for new products"
            />
          </div>
        )}
        <Toggle
          checked={org.pricesIncludeTax}
          onChange={(v) => set({ pricesIncludeTax: v })}
          label="Rates include GST"
          hint="Wholesale rates are usually quoted inclusive"
        />
        <Toggle
          checked={org.roundOff}
          onChange={(v) => set({ roundOff: v })}
          label="Round off bill totals"
          hint="To the nearest rupee"
        />

        <div className="py-3">
          <div className="mb-1.5 text-[15px] text-ink">Selling below stock</div>
          <Segmented<OversellPolicy>
            value={org.oversellPolicy}
            onChange={(v) => set({ oversellPolicy: v })}
            options={[
              { value: 'block', label: 'Block' },
              { value: 'warn', label: 'Warn' },
              { value: 'allow', label: 'Allow' },
            ]}
          />
          <p className="mt-1.5 text-[12px] text-ink-3">
            Warn lets you bill anyway and shows the shortfall — stock goes negative and
            appears in the recount.
          </p>
        </div>

        <div className="py-3">
          <div className="mb-1.5 text-[15px] text-ink">Printed bill</div>
          <Segmented
            value={org.invoiceTemplate}
            onChange={(v) => set({ invoiceTemplate: v })}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'gst', label: 'Tax invoice' },
              { value: 'plain', label: 'Plain bill' },
            ]}
          />
        </div>
      </div>

      <SectionLabel>how a line is typed</SectionLabel>
      <div className="px-4">
        <div className="py-2">
          <div className="mb-1.5 text-[13px] text-ink-2">Shop default</div>
          <Segmented<LineEntryMode>
            value={org.lineEntryMode}
            onChange={(v) => set({ lineEntryMode: v })}
            options={[
              { value: 'pad', label: 'Size pad' },
              { value: 'grid', label: 'Grid' },
              { value: 'shorthand', label: 'Typing' },
            ]}
          />
        </div>
        <div className="py-2">
          <div className="mb-1.5 text-[13px] text-ink-2">
            This phone — pick a language just for this device, or follow the shop
          </div>
          <Segmented
            value={prefs.lineEntryMode ?? 'default'}
            onChange={(v) =>
              setPrefs({ lineEntryMode: v === 'default' ? null : (v as LineEntryMode) })
            }
            options={[
              { value: 'default', label: 'Use shop' },
              { value: 'pad', label: 'Pad' },
              { value: 'grid', label: 'Grid' },
              { value: 'shorthand', label: 'Typing' },
            ]}
          />
        </div>
        <Toggle
          checked={org.padAutoAdvance}
          onChange={(v) => set({ padAutoAdvance: v })}
          label="Jump to the next size after one digit"
          hint="Makes a four-size run four taps — but then a two-digit quantity like 10 cannot be typed. Off by default."
        />
        <p className="pb-2 text-[12px] text-ink-3">
          All three are built. The pad puts sizes inside the keypad and auto-advances; the
          grid is a cell per size; typing takes the whole run as <code>s2 m2 l2 xl2</code>.
        </p>
      </div>

      <SectionLabel>language</SectionLabel>
      <div className="space-y-3 px-4">
        <div>
          <div className="mb-1.5 text-[13px] text-ink-2">
            This phone — pick a language just for this device, or follow the shop
          </div>
          <Segmented
            value={prefs.lang ?? 'shop'}
            onChange={(v) => setPrefs({ lang: v === 'shop' ? null : (v as Lang) })}
            options={[
              { value: 'shop', label: 'Same as shop' },
              ...LANGUAGES.map((l) => ({ value: l.code, label: l.native })),
            ]}
          />
        </div>
        <div>
          <div className="mb-1.5 text-[13px] text-ink-2">Shop default</div>
          <Segmented
            value={org.lang ?? 'en'}
            onChange={(v) => set({ lang: v as Lang })}
            options={LANGUAGES.map((l) => ({ value: l.code, label: l.native }))}
          />
        </div>
        <p className="text-[12px] text-ink-3">
          Tanglish is Tamil written in English letters — no Tamil keyboard needed. Money,
          quantities and dates stay in digits in every language, and the printed bill stays
          in English because a customer or a tax officer may need to read it.
          {' '}Currently showing: <strong className="text-ink">
            {LANGUAGES.find((l) => l.code === lang)?.native}
          </strong>
        </p>
      </div>

      <SectionLabel>appearance</SectionLabel>
      <div className="space-y-3 px-4">
        <Segmented<ThemeChoice>
          value={prefs.theme}
          onChange={(v) => setPrefs({ theme: v })}
          options={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
            { value: 'auto', label: 'Auto' },
          ]}
        />
        <div className="flex items-center gap-3">
          <label className="flex-1 text-[14px] text-ink">Accent colour</label>
          <input
            type="color"
            defaultValue={getComputedStyle(document.documentElement)
              .getPropertyValue('--accent')
              .trim()}
            onChange={(e) => {
              document.documentElement.style.setProperty('--accent', e.target.value)
            }}
            className="h-9 w-16 rounded border border-hairline bg-surface"
          />
          <button
            onClick={() => applyBrandTheme()}
            className="text-[13px] text-accent"
          >
            Reset
          </button>
        </div>
        <p className="text-[12px] text-ink-3">
          Changing accent re-values one token. Both themes update; print stays black on white.
        </p>
      </div>

      <SectionLabel>manager access</SectionLabel>
      <div className="px-4">
        <div className="py-3">
          <div className="mb-1.5 text-[15px] text-ink">Bills a manager can open</div>
          <Segmented
            value={org.managerHistoryDays === -1 ? 'all' : 'own'}
            onChange={(v) => set({ managerHistoryDays: v === 'all' ? -1 : 0 })}
            options={[
              { value: 'own', label: 'Only their own' },
              { value: 'all', label: 'Every bill' },
            ]}
          />
          <p className="mt-1.5 text-[12px] text-ink-3">
            A manager who can open every bill can add up your revenue. "Only their own"
            still lets them collect, because what each customer owes is a separate screen
            they always have. There is no middle option like "last 60 days": Firestore can
            only enforce a rule it can prove from the query itself, and a rolling date
            window is not provable — it would look enforced while doing nothing.
          </p>
        </div>
        <Toggle
          checked={org.managerCanReadCosts}
          onChange={(v) => set({ managerCanReadCosts: v })}
          label="Manager can see purchase cost"
          hint="They type costs into purchase bills anyway. Turning this off means their sale bills record no margin until you run Rebuild profit."
        />
      </div>

      <SectionLabel>users</SectionLabel>
      <div className="px-4">
        <Button variant="ghost" className="w-full" onClick={() => navigate('/users')}>
          Manage users &amp; roles
        </Button>
      </div>

      <SectionLabel>data &amp; repair</SectionLabel>
      <div className="space-y-2 px-4">
        <Button
          variant="ghost"
          className="w-full"
          disabled={!!busy}
          onClick={() =>
            run('stock', async () => {
              const drift = await recountFromLedger()
              return drift.length
                ? `Fixed ${drift.length} combination${drift.length === 1 ? '' : 's'}.`
                : 'Stock matches the ledger exactly.'
            })
          }
        >
          {busy === 'stock' ? 'Recounting…' : 'Recount stock from ledger'}
        </Button>
        <Button
          variant="ghost"
          className="w-full"
          disabled={!!busy}
          onClick={() =>
            run('accounts', async () => {
              const drift = await recountAccounts()
              return drift.length
                ? `Fixed ${drift.length} account balance${drift.length === 1 ? '' : 's'}.`
                : 'Account balances match the cash book.'
            })
          }
        >
          {busy === 'accounts' ? 'Recounting…' : 'Recount account balances'}
        </Button>
        <Button
          variant="ghost"
          className="w-full"
          disabled={!!busy}
          onClick={() =>
            run('rollups', async () => {
              const months = await rebuildMonthlyRollups(costOf)
              return `Rebuilt ${months} month${months === 1 ? '' : 's'} of profit.`
            })
          }
        >
          {busy === 'rollups' ? 'Rebuilding…' : 'Rebuild profit from bills'}
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => navigate('/import')}>
          Import from a sheet
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => navigate('/backup')}>
          Backup &amp; export
        </Button>
        {result && <p className="pt-1 text-[13px] text-ink-2">{result}</p>}
        <p className="text-[12px] text-ink-3">
          The ledgers are the truth; these rebuild the fast counters from them. Safe to run
          any time.
        </p>
      </div>

      <div className="px-4 pt-6 text-[12px] text-ink-3">
        Signed in as {profile?.displayName} · series {profile?.invoiceSeriesPrefix}
      </div>
    </div>
  )
}
