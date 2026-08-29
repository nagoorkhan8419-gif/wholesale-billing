import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button, Input, Select } from '../../components/ui'
import { toPaise } from '../../lib/money'
import { createParty, updateParty } from '../../data/parties'
import { useApp, useT } from '../../store'
import type { PartyType } from '../../data/schema'

export default function PartyEditor() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const t = useT()
  const org = useApp((s) => s.org)
  const profile = useApp((s) => s.profile)
  const parties = useApp((s) => s.parties)
  const existing = parties.find((p) => p.id === id)

  const [type, setType] = useState<PartyType>(
    existing?.type ?? ((params.get('type') as PartyType) || 'customer'),
  )
  const [name, setName] = useState(existing?.name ?? '')
  const [phone, setPhone] = useState(existing?.phone ?? '')
  const [address, setAddress] = useState(existing?.billingAddress ?? '')
  const [gstin, setGstin] = useState(existing?.gstin ?? '')
  const [stateCode, setStateCode] = useState(existing?.stateCode ?? org.stateCode)
  const [opening, setOpening] = useState(0)
  const [busy, setBusy] = useState(false)

  async function save() {
    if (!profile || !name.trim()) return
    setBusy(true)
    try {
      const fields = {
        type,
        name: name.trim(),
        phone: phone.trim(),
        email: '',
        gstin: gstin.trim(),
        stateCode: stateCode.trim(),
        billingAddress: address.trim(),
        notes: '',
      }
      if (existing) await updateParty(profile.uid, existing.id, fields)
      else
        createParty(profile.uid, {
          ...fields,
          // A customer's opening balance is what they owe us; a supplier's runs
          // the other way, so the sign is set here rather than asked for.
          openingBalance: type === 'supplier' ? -opening : opening,
        })
      navigate(-1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pb-6">
      <div className="flex items-center gap-3 border-b border-hairline bg-surface px-4 py-3">
        <button onClick={() => navigate(-1)} className="text-[15px] text-ink-2">←</button>
        <div className="cond flex-1 text-[17px] font-bold text-ink">
          {existing
            ? existing.name
            : type === 'supplier'
              ? t('party.newSupplier')
              : t('party.newCustomer')}
        </div>
      </div>

      <div className="space-y-3 p-4">
        {!existing && (
          <Select label={t('form.type')} value={type} onChange={(e) => setType(e.target.value as PartyType)}>
            <option value="customer">{t('party.customer')}</option>
            <option value="supplier">{t('party.supplier')}</option>
            <option value="both">{t('party.both')}</option>
          </Select>
        )}
        <Input label={t('party.name')} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ramesh Textiles" />
        <Input label={t('form.phone')} inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98240 33111" />
        <Input label={t('party.address')} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Ring Road, Surat" />
        {org.gstEnabled && (
          <div className="grid grid-cols-2 gap-3">
            <Input label={t('party.gstin')} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="24AAFCR5678K1Z9" />
            <Input
              label={t('party.stateCode')}
              value={stateCode}
              onChange={(e) => setStateCode(e.target.value)}
              hint={t('party.sameState')}
            />
          </div>
        )}
        {!existing && (
          <Input
            label={type === 'supplier' ? t('party.openingOwe') : t('party.openingOwed')}
            inputMode="decimal"
            value={opening ? opening / 100 : ''}
            onChange={(e) => setOpening(toPaise(e.target.value))}
            hint={t('party.startFresh')}
          />
        )}
        <Button className="w-full" onClick={save} disabled={busy || !name.trim()}>
          {busy ? '…' : t('action.save')}
        </Button>
      </div>
    </div>
  )
}
