import { useApp, useT } from '../store'

/**
 * Offline billing only feels safe if the app says so out loud. "Saved on this
 * device" is the honest description of a queued write -- it is durable in
 * IndexedDB, it is simply not on the server yet.
 */
export default function SyncBadge() {
  const sync = useApp((s) => s.sync)
  const t = useT()

  const map = {
    synced: { color: 'var(--sync-ok)', text: t('sync.synced') },
    pending: { color: 'var(--offline)', text: t('sync.saving') },
    offline: { color: 'var(--offline)', text: t('sync.offline') },
  } as const
  const { color, text } = map[sync]

  return (
    <span className="inline-flex items-center gap-1.5 text-[12px]" style={{ color }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {text}
    </span>
  )
}
