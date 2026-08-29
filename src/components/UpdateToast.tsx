/**
 * The whole dynamic-update mechanism, from the app's side.
 *
 * The installed APK is a TWA wrapper holding no application code, so shipping
 * an upgrade IS a deploy. What was missing is the last mile: with `autoUpdate`,
 * a new service worker installs on one launch and only takes control on the
 * NEXT one, so a shopkeeper who opens the app, looks for a new feature and does
 * not find it concludes the update never arrived.
 *
 * So this does three things:
 *  - checks for a new build every 30 minutes, and whenever the app is brought
 *    back to the foreground, which is what actually happens on a phone;
 *  - reloads by itself once a new worker takes control, but never mid-bill;
 *  - still offers a manual "Update now" so nobody has to wait or guess.
 */
import { useEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useApp } from '../store'

const CHECK_EVERY_MS = 30 * 60 * 1000

export default function UpdateToast() {
  const sync = useApp((s) => s.sync)
  const [reloading, setReloading] = useState(false)
  const registration = useRef<ServiceWorkerRegistration | null>(null)

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      if (!reg) return
      registration.current = reg

      const check = () => {
        // Only worth asking when there is a network to ask over.
        if (navigator.onLine) reg.update().catch(() => {})
      }

      const interval = setInterval(check, CHECK_EVERY_MS)
      // Coming back to the app is the moment a phone user would expect a
      // refresh to have happened.
      const onVisible = () => {
        if (document.visibilityState === 'visible') check()
      }
      document.addEventListener('visibilitychange', onVisible)
      window.addEventListener('online', check)

      return () => {
        clearInterval(interval)
        document.removeEventListener('visibilitychange', onVisible)
        window.removeEventListener('online', check)
      }
    },
  })

  /*
   * Take the update on our own once it is ready -- but never while writes are
   * still queued locally. Reloading then is safe (the queue lives in IndexedDB,
   * not memory) yet it looks alarming mid-bill, so we wait for a calm moment.
   */
  useEffect(() => {
    if (!needRefresh || reloading) return
    if (sync !== 'synced') return

    const id = setTimeout(() => {
      setReloading(true)
      updateServiceWorker(true)
    }, 3000)
    return () => clearTimeout(id)
  }, [needRefresh, sync, reloading, updateServiceWorker])

  if (!needRefresh) return null

  return (
    <div
      className="no-print fixed inset-x-4 bottom-20 z-50 flex items-center justify-between gap-3 rounded-xl px-4 py-3 shadow-lg"
      style={{ background: 'var(--text-1)', color: 'var(--bg-surface)' }}
    >
      <span className="text-[14px]">
        {reloading ? 'Updating…' : 'A new version is ready.'}
      </span>
      {!reloading && (
        <button
          onClick={() => {
            setReloading(true)
            updateServiceWorker(true)
          }}
          className="shrink-0 rounded-lg px-3 py-1.5 text-[14px] font-medium"
          style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
        >
          Update now
        </button>
      )}
    </div>
  )
}
