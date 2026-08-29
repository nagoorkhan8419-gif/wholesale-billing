import { serverTimestamp } from 'firebase/firestore'
import { newId } from '../lib/ids'
import { SCHEMA_VERSION } from './schema'
import type { BaseDoc } from './schema'

/** The fields every new document carries. Id is client-generated on purpose. */
export function newDoc(uid: string, id = newId()): BaseDoc {
  const now = Date.now()
  return {
    id,
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    createdBy: uid,
    updatedAt: now,
    // Resolves server-side; stays null in the local cache until the write syncs.
    serverAt: serverTimestamp() as unknown as null,
    deleted: false,
  }
}

export function touch(uid: string) {
  return {
    updatedAt: Date.now(),
    createdBy: uid,
    serverAt: serverTimestamp(),
  }
}

/** "daily-2026-08-29" in local time, which is the day the shop actually traded. */
export function dailyRollupId(when: Date = new Date()): string {
  const y = when.getFullYear()
  const m = String(when.getMonth() + 1).padStart(2, '0')
  const d = String(when.getDate()).padStart(2, '0')
  return `daily-${y}-${m}-${d}`
}

/** "2026-08" -- lets a monthly rollup be addressed without date arithmetic. */
export function monthKeyOf(when: number | Date = Date.now()): string {
  const d = when instanceof Date ? when : new Date(when)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** "A" + 42 -> "A-0042". Per-user series keeps offline numbering collision-free. */
export function formatSeriesNo(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(4, '0')}`
}
