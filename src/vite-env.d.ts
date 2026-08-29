/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
  readonly VITE_BRAND?: string
  readonly VITE_USE_EMULATOR?: string
  readonly VITE_FB_API_KEY?: string
  readonly VITE_FB_AUTH_DOMAIN?: string
  readonly VITE_FB_PROJECT_ID?: string
  readonly VITE_FB_STORAGE_BUCKET?: string
  readonly VITE_FB_SENDER_ID?: string
  readonly VITE_FB_APP_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
