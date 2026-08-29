import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * The brand is chosen at build time: VITE_BRAND=acme npm run build.
 * `@brand` resolves to that brand's folder, so brand.json is a compile-time
 * import with no runtime fetch and no bundle of every brand's assets.
 */
const brandId = process.env.VITE_BRAND ?? 'default'

// Read the brand at config time so the manifest, the page title and the iOS
// home-screen name all come from one place. These are baked in at build: a
// rename in Settings changes the app and the bill, but a phone that already
// installed the app keeps its old icon label until it is re-added.
const brandFile = JSON.parse(
  readFileSync(fileURLToPath(new URL(`./brands/${brandId}/brand.json`, import.meta.url)), 'utf8'),
)

export default defineConfig({
  resolve: {
    alias: {
      '@brand': fileURLToPath(new URL(`./brands/${brandId}`, import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  plugins: [
    {
      name: 'brand-html',
      transformIndexHtml(html: string) {
        return html.replaceAll('%VITE_APP_NAME%', brandFile.name)
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      // The installed APK is a thin TWA wrapper holding no app code, so a new
      // deploy IS the update channel. autoUpdate keeps the service worker from
      // pinning users to a stale build.
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
      },
      manifest: {
        name: brandFile.name,
        short_name: brandFile.name,
        description: brandFile.tagline,
        start_url: '/',
        display: 'standalone',
        background_color: brandFile.theme.bg,
        // Matches the icon, so the splash and status bar read as one thing.
        theme_color: brandFile.theme.accent,
        icons: [
          { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          // A separate artwork with the safe-zone padding Android needs, rather
          // than the square one re-labelled -- otherwise the launcher crops it.
          {
            src: '/brand/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
})
