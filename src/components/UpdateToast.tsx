import { useRegisterSW } from 'virtual:pwa-register/react'

/**
 * The whole dynamic-update mechanism, from the app's side.
 *
 * The installed APK is a TWA wrapper containing no application code, so shipping
 * an upgrade is just deploying the web build. The service worker picks it up in
 * the background; this prompts the user to take it. Nobody reinstalls anything.
 */
export default function UpdateToast() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true })

  if (!needRefresh) return null

  return (
    <div className="no-print fixed inset-x-4 bottom-20 z-50 flex items-center justify-between gap-3 rounded-xl bg-ink px-4 py-3 text-white shadow-lg">
      <span className="text-sm">A new version is ready.</span>
      <button
        onClick={() => updateServiceWorker(true)}
        className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-medium"
      >
        Update
      </button>
    </div>
  )
}
