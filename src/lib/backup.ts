/**
 * Getting a backup off the device.
 *
 * Two routes, and the difference matters:
 *
 *  - `shareFile` opens the phone's own share sheet, where Google Drive is a
 *    target alongside WhatsApp, Files and everything else. It needs no OAuth
 *    client, no consent screen, no API quota and no cost, and it works on
 *    Android and iOS. This is the one to offer first.
 *  - `downloadFile` saves to the device. The fallback on desktop, where the
 *    share sheet does not exist.
 *
 * A direct Drive API integration is possible (the `drive.file` scope is
 * non-sensitive, so it needs no Google verification), but it means shipping an
 * OAuth client id per brand and handling token refresh. The share sheet puts
 * the same file in the same Drive with one tap, so that complexity is not
 * bought until someone actually needs unattended, scheduled uploads.
 */

const LAST_BACKUP_KEY = 'stockbook.lastBackup.v1'

export function canShareFiles(): boolean {
  if (typeof navigator === 'undefined' || !navigator.share) return false
  // canShare must be probed with an actual file: some browsers expose share()
  // for text/links but reject files.
  try {
    const probe = new File(['x'], 'probe.txt', { type: 'text/plain' })
    return !!navigator.canShare?.({ files: [probe] })
  } catch {
    return false
  }
}

export type BackupOutcome = 'shared' | 'downloaded' | 'cancelled'

/** Opens the share sheet. Google Drive appears there on both Android and iOS. */
export async function shareFile(
  filename: string,
  content: string,
  mime: string,
  shopName: string,
): Promise<BackupOutcome> {
  const file = new File([content], filename, { type: mime })
  try {
    await navigator.share({
      files: [file],
      title: filename,
      text: `${shopName} backup — ${new Date().toLocaleDateString('en-IN')}`,
    })
    markBackedUp()
    return 'shared'
  } catch (e) {
    // AbortError means the person closed the sheet; anything else is a real
    // failure and should fall back to a plain download rather than vanish.
    if ((e as Error)?.name === 'AbortError') return 'cancelled'
    downloadFile(filename, content, mime)
    return 'downloaded'
  }
}

export function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
  markBackedUp()
}

export function markBackedUp(when = Date.now()): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, String(when))
  } catch {
    // A device that cannot remember this still backs up fine; it just nags.
  }
}

export function lastBackupAt(): number | null {
  try {
    const raw = localStorage.getItem(LAST_BACKUP_KEY)
    return raw ? Number(raw) : null
  } catch {
    return null
  }
}

export function daysSinceBackup(now = Date.now()): number | null {
  const last = lastBackupAt()
  return last === null ? null : Math.floor((now - last) / 86_400_000)
}

/** Never backed up, or more than a week ago. */
export function backupIsStale(now = Date.now()): boolean {
  const days = daysSinceBackup(now)
  return days === null || days >= 7
}
