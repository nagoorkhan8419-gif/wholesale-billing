/**
 * Firebase singletons.
 *
 * The offline story rests entirely on persistentLocalCache: the SDK keeps an
 * IndexedDB mirror, serves reads from it instantly, and queues writes there
 * until the network returns. We deliberately do NOT maintain a second local
 * database -- one local source of truth is what makes "no data loss" tractable.
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'
import { firebaseConfig } from './brand'

export const app = initializeApp(firebaseConfig)

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    // Without this, a second open tab silently disables persistence.
    tabManager: persistentMultipleTabManager(),
  }),
})

export const auth = getAuth(app)

/** Point at the local emulator suite for development and tests. */
export const usingEmulator = import.meta.env.VITE_USE_EMULATOR === '1'

if (usingEmulator) {
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
}
