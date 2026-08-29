import { useEffect, useState } from 'react'
import { useApp } from '../store'

/**
 * The one genuine data-loss window in this app is a write that is queued locally
 * but has not reached Firestore. Synced data is safe; queued data lives only in
 * this browser's IndexedDB. So a queue that has been stuck for a while stops
 * being ambient state and starts being something the user must act on.
 */
const STALE_AFTER_MS = 60 * 60 * 1000

export default function PendingWritesBanner() {
  const sync = useApp((s) => s.sync)
  const pendingSince = useApp((s) => s.pendingSince)
  const [, tick] = useState(0)

  // Re-render each minute so the banner appears without needing a state change.
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 60_000)
    return () => clearInterval(id)
  }, [])

  if (sync === 'synced' || !pendingSince) return null
  const stale = Date.now() - pendingSince > STALE_AFTER_MS
  if (!stale) return null

  const hours = Math.floor((Date.now() - pendingSince) / 3_600_000)

  return (
    <div
      className="no-print px-4 py-2 text-[13px]"
      style={{ background: 'var(--offline-wash)', color: 'var(--offline)' }}
    >
      <strong>Not backed up yet.</strong> Bills saved here have been waiting {hours}h to
      upload. Open the app with internet so they reach the cloud.
    </div>
  )
}
