/**
 * The white-label contract. Every brand ships a brand.json matching this shape;
 * nothing brand-specific may be hardcoded anywhere else in the app.
 *
 * Build-time values (theme, currency, firebase project) come from here.
 * Anything an admin can change without a redeploy lives in Firestore config/org
 * instead, and overrides these at runtime.
 */
import brandJson from '@brand/brand.json'

export interface BrandTheme {
  primary: string
  primaryFg: string
  accent: string
  bg: string
  surface: string
  text: string
  muted: string
  border: string
  danger: string
  success: string
}

export interface Brand {
  id: string
  name: string
  legalName: string
  tagline: string
  logo: string
  theme: BrandTheme
  locale: string
  currency: string
  currencySymbol: string
  gst: {
    enabled: boolean
    gstin: string
    stateCode: string
    defaultRatePct: number
    pricesIncludeTax: boolean
  }
  invoice: {
    title: string
    termsNote: string
    showHsn: boolean
    roundOff: boolean
  }
  /** Reusable axis presets so a new product is a pick, not 12 keystrokes. */
  sizePresets: Record<string, string[]>
  colorPresets: string[]
  features: { barcode: boolean; purchases: boolean; parties: boolean }
  firebase: {
    apiKey: string
    authDomain: string
    projectId: string
    storageBucket: string
    messagingSenderId: string
    appId: string
  }
}

export const brand = brandJson as Brand

/**
 * Firebase web config is not a secret (security lives in the rules), but env
 * vars let you point a build at a different project without editing the brand.
 */
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FB_API_KEY || brand.firebase.apiKey,
  authDomain: import.meta.env.VITE_FB_AUTH_DOMAIN || brand.firebase.authDomain,
  projectId: import.meta.env.VITE_FB_PROJECT_ID || brand.firebase.projectId,
  storageBucket:
    import.meta.env.VITE_FB_STORAGE_BUCKET || brand.firebase.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FB_SENDER_ID || brand.firebase.messagingSenderId,
  appId: import.meta.env.VITE_FB_APP_ID || brand.firebase.appId,
}

/** Paints the brand palette as CSS variables so Tailwind tokens pick it up. */
export function applyBrandTheme(theme: BrandTheme = brand.theme): void {
  const root = document.documentElement
  for (const [key, value] of Object.entries(theme)) {
    root.style.setProperty(`--brand-${kebab(key)}`, value)
  }
}

function kebab(s: string): string {
  return s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
}
