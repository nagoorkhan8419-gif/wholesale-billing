import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

/**
 * Kept separate from vite.config.ts: vitest ships its own copy of vite, and
 * merging the two makes their plugin types collide at build time.
 *
 * The @brand alias is still needed here, because modules under test import the
 * data layer, which reaches brand.json for the Firebase project id.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@brand': fileURLToPath(new URL('./brands/default', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
