import { useNavigate } from 'react-router-dom'
import { Button, SectionLabel } from '../../components/ui'
import { can } from '../../data/users'
import { signOut } from '../../data/auth'
import { useState } from 'react'
import { useApp, useT } from '../../store'
import ChangeSecret from './ChangeSecret'

/** The manager's "Me" tab and the owner's "More" tab are the same screen with
 *  a different list -- the entries an owner sees simply are not built into the
 *  manager's list. */
export default function MoreScreen() {
  const navigate = useNavigate()
  const t = useT()
  const [secretOpen, setSecretOpen] = useState(false)
  const profile = useApp((s) => s.profile)
  const org = useApp((s) => s.org)
  const sync = useApp((s) => s.sync)
  const isAdmin = can.viewDashboard(profile)

  const adminLinks = [
    { to: '/parties', label: t('more.parties') },
    { to: '/purchases', label: t('more.purchaseBills') },
    { to: '/accounts', label: t('more.accounts') },
    { to: '/expenses', label: t('exp.title') },
    { to: '/import', label: t('more.import') },
    { to: '/backup', label: t('more.backup') },
    { to: '/users', label: t('more.users') },
    { to: '/settings', label: t('more.settings') },
  ]
  const managerLinks = [
    { to: '/bill', label: t('bill.newSale') },
    { to: '/purchase', label: t('bill.newPurchase') },
    { to: '/purchases', label: t('more.purchaseBills') },
    { to: '/parties', label: t('more.parties') },
    { to: '/stock/new', label: t('mgr.addProduct') },
  ]

  return (
    <div className="pb-8">
      <div className="bg-surface px-4 py-4">
        <div className="cond text-[20px] font-bold text-ink">{profile?.displayName}</div>
        <div className="text-[13px] text-ink-2">
          {isAdmin ? t('dash.owner') : t('dash.manager')} · {org.name}
        </div>
      </div>

      <SectionLabel>{t('misc.goTo')}</SectionLabel>
      {(isAdmin ? adminLinks : managerLinks).map((l) => (
        <button
          key={l.to}
          onClick={() => navigate(l.to)}
          className="flex w-full items-center justify-between border-b border-hairline bg-surface px-4 py-3.5 text-left active:bg-sunken"
        >
          <span className="text-[15px] text-ink">{l.label}</span>
          <span className="text-ink-3">›</span>
        </button>
      ))}

      {!isAdmin && (
        <p className="px-4 py-4 text-[13px] text-ink-3">
          {t('more.notYours')}
        </p>
      )}

      <SectionLabel>{t('misc.thisDevice')}</SectionLabel>
      <div className="px-4 text-[13px] text-ink-2">
        <div className="py-1">
          {t('sync.synced')}: {sync === 'synced' ? t('more.syncAll') : t('more.syncPending')}
        </div>
      </div>

      <div className="space-y-2 px-4 pt-6">
        <Button variant="ghost" className="w-full" onClick={() => setSecretOpen(true)}>
          {t('user.changeMine')}
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => signOut()}>
          {t('action.signOut')}
        </Button>
      </div>

      <ChangeSecret open={secretOpen} onClose={() => setSecretOpen(false)} />
    </div>
  )
}
