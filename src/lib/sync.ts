/**
 * Sync visibility.
 *
 * Firestore queues offline writes in IndexedDB and replays them silently, which
 * is exactly what we want mechanically -- but a shopkeeper billing on a dead
 * connection needs to SEE that nothing has been lost. This exposes both the
 * browser's online state and Firestore's own pending-write flag.
 */
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { db } from './firebase'
import { COL } from '../data/schema'

export type SyncState = 'synced' | 'pending' | 'offline'

export function watchSync(cb: (state: SyncState, pendingWrites: boolean) => void) {
  let pending = false
  let online = navigator.onLine

  const emit = () => cb(!online ? 'offline' : pending ? 'pending' : 'synced', pending)

  const onOnline = () => {
    online = true
    emit()
  }
  const onOffline = () => {
    online = false
    emit()
  }
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)

  /*
   * Watches ITEMS rather than invoices.
   *
   * Every sale and every purchase writes item stock in the same batch, so
   * pending writes show up here just as reliably -- and unlike the invoice
   * collection, items are readable by every role. Watching invoices meant a
   * manager's sync badge query was denied outright, which silently broke the
   * one indicator telling them an offline bill was safe.
   */
  const stop = onSnapshot(
    query(collection(db, COL.items), where('deleted', '==', false)),
    { includeMetadataChanges: true },
    (snap) => {
      pending = snap.metadata.hasPendingWrites
      emit()
    },
    () => {
      pending = false
      emit()
    },
  )

  emit()
  return () => {
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    stop()
  }
}
